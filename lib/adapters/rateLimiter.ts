import { Prisma } from "@prisma/client";
import prisma from "@/lib/db";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
  reset(key: string): Promise<void>;
}

/**
 * PostgreSQL-backed rate limiter (`rate_limit_buckets` table) using atomic conditional
 * updates so rate limits are shared consistently across serverless instances (e.g. Vercel).
 * Swap for Redis (e.g. Upstash) for higher-throughput edge workloads by implementing `RateLimiter`.
 */
export class DatabaseRateLimiter implements RateLimiter {
  private lastPruneAt = 0;

  private async pruneExpiredIfNeeded(now: Date): Promise<void> {
    if (now.getTime() - this.lastPruneAt < 60_000) {
      return;
    }
    this.lastPruneAt = now.getTime();
    await prisma.rateLimitBucket.deleteMany({
      where: { expiresAt: { lte: now } },
    });
  }

  async consume(
    key: string,
    limit: number,
    windowMs: number
  ): Promise<RateLimitResult> {
    const maxAttempts = 5;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const nowMs = Date.now();
      const now = new Date(nowMs);
      const nextExpiresAt = new Date(nowMs + windowMs);

      await this.pruneExpiredIfNeeded(now);

      const existing = await prisma.rateLimitBucket.findUnique({
        where: { key },
      });

      if (!existing) {
        try {
          await prisma.rateLimitBucket.create({
            data: {
              key,
              count: 1,
              expiresAt: nextExpiresAt,
            },
          });
          return {
            allowed: true,
            limit,
            remaining: Math.max(0, limit - 1),
            resetAt: nextExpiresAt.getTime(),
            retryAfterSeconds: 0,
          };
        } catch (err) {
          if (
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === "P2002"
          ) {
            continue;
          }
          throw err;
        }
      }

      if (existing.expiresAt.getTime() <= nowMs) {
        const resetResult = await prisma.rateLimitBucket.updateMany({
          where: {
            key,
            expiresAt: { lte: now },
          },
          data: {
            count: 1,
            expiresAt: nextExpiresAt,
          },
        });
        if (resetResult.count === 0) {
          continue;
        }
        return {
          allowed: true,
          limit,
          remaining: Math.max(0, limit - 1),
          resetAt: nextExpiresAt.getTime(),
          retryAfterSeconds: 0,
        };
      }

      if (existing.count >= limit) {
        const resetAt = existing.expiresAt.getTime();
        return {
          allowed: false,
          limit,
          remaining: 0,
          resetAt,
          retryAfterSeconds: Math.max(1, Math.ceil((resetAt - nowMs) / 1000)),
        };
      }

      const incremented = await prisma.rateLimitBucket.updateMany({
        where: {
          key,
          count: { lt: limit },
          expiresAt: { gt: now },
        },
        data: {
          count: { increment: 1 },
        },
      });

      if (incremented.count === 0) {
        continue;
      }

      const latest = await prisma.rateLimitBucket.findUnique({
        where: { key },
      });
      const count = latest?.count ?? existing.count + 1;
      const resetAt = (latest?.expiresAt ?? existing.expiresAt).getTime();

      return {
        allowed: true,
        limit,
        remaining: Math.max(0, limit - count),
        resetAt,
        retryAfterSeconds: 0,
      };
    }

    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAt: Date.now() + windowMs,
      retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
    };
  }

  async reset(key: string): Promise<void> {
    await prisma.rateLimitBucket.deleteMany({
      where: { key },
    });
  }
}

export const rateLimiter: RateLimiter = new DatabaseRateLimiter();
