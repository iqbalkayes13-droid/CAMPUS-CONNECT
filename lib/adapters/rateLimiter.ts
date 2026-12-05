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
 * Default in-memory sliding-window rate limiter for single-process local runs.
 * NOTE: Production multi-instance deployments MUST swap this for a shared Redis-backed
 * `RateLimiter` implementation so limits are enforced consistently across instances.
 */
export class InMemoryRateLimiter implements RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private lastPruneAt = Date.now();

  private pruneExpired(now: number, maxWindowMs: number): void {
    if (now - this.lastPruneAt < 60_000) {
      return;
    }
    this.lastPruneAt = now;
    for (const [key, timestamps] of this.hits.entries()) {
      const valid = timestamps.filter((ts) => now - ts < maxWindowMs);
      if (valid.length === 0) {
        this.hits.delete(key);
      } else {
        this.hits.set(key, valid);
      }
    }
  }

  async consume(
    key: string,
    limit: number,
    windowMs: number
  ): Promise<RateLimitResult> {
    const now = Date.now();
    this.pruneExpired(now, windowMs);

    const windowStart = now - windowMs;
    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > windowStart);

    if (recent.length >= limit) {
      const oldest = recent[0];
      const resetAt = oldest + windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
      this.hits.set(key, recent);
      return {
        allowed: false,
        limit,
        remaining: 0,
        resetAt,
        retryAfterSeconds,
      };
    }

    recent.push(now);
    this.hits.set(key, recent);
    const resetAt = recent[0] + windowMs;
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - recent.length),
      resetAt,
      retryAfterSeconds: 0,
    };
  }

  async reset(key: string): Promise<void> {
    this.hits.delete(key);
  }
}

export const rateLimiter: RateLimiter = new InMemoryRateLimiter();
