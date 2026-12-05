import { NextResponse } from "next/server";
import { rateLimiter } from "@/lib/adapters/rateLimiter";
import { RATE_LIMITS } from "./constants";

export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function rateLimitErrorResponse(retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    { error: "Too many requests. Please try again later." },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
      },
    }
  );
}

export async function enforceAuthRateLimit(
  kind: "login" | "signup",
  ip: string,
  normalizedEmail: string
): Promise<NextResponse | null> {
  const { limit, windowMs } = RATE_LIMITS.AUTH;

  const ipResult = await rateLimiter.consume(
    `auth:${kind}:ip:${ip}`,
    limit,
    windowMs
  );
  if (!ipResult.allowed) {
    return rateLimitErrorResponse(ipResult.retryAfterSeconds);
  }

  const accountResult = await rateLimiter.consume(
    `auth:${kind}:account:${normalizedEmail}`,
    limit,
    windowMs
  );
  if (!accountResult.allowed) {
    return rateLimitErrorResponse(accountResult.retryAfterSeconds);
  }

  return null;
}

export async function enforceGeneralApiRateLimit(
  request: Request
): Promise<NextResponse | null> {
  const ip = getClientIp(request);
  const { limit, windowMs } = RATE_LIMITS.GENERAL_API;
  const result = await rateLimiter.consume(`api:ip:${ip}`, limit, windowMs);
  if (!result.allowed) {
    return rateLimitErrorResponse(result.retryAfterSeconds);
  }
  return null;
}

export async function enforceMessageRateLimit(
  userId: string
): Promise<NextResponse | null> {
  const { limit, windowMs } = RATE_LIMITS.MESSAGE;
  const result = await rateLimiter.consume(
    `hub:post:user:${userId}`,
    limit,
    windowMs
  );
  if (!result.allowed) {
    return rateLimitErrorResponse(result.retryAfterSeconds);
  }
  return null;
}
