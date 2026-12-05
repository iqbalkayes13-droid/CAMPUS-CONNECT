import crypto from "crypto";
import { NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "./constants";

export function parseCookieHeader(cookieHeader: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!name) continue;
    try {
      cookies.set(name, decodeURIComponent(rawValue));
    } catch {
      cookies.set(name, rawValue);
    }
  }
  return cookies;
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function setCsrfCookie(response: NextResponse, token: string): void {
  response.cookies.set(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const forwardedHost = request.headers.get("x-forwarded-host");
  const hostHeader = forwardedHost ?? request.headers.get("host");

  let expectedHost = hostHeader;
  if (!expectedHost) {
    try {
      expectedHost = new URL(request.url).host;
    } catch {
      return false;
    }
  }

  if (origin) {
    try {
      return new URL(origin).host === expectedHost;
    } catch {
      return false;
    }
  }

  if (referer) {
    try {
      return new URL(referer).host === expectedHost;
    } catch {
      return false;
    }
  }

  return true;
}

export function verifyCsrf(
  request: Request,
  options: { requireDoubleSubmit?: boolean } = {}
): { ok: true } | { ok: false; reason: string } {
  if (!verifyOrigin(request)) {
    return { ok: false, reason: "Invalid request origin" };
  }

  const requireDoubleSubmit = options.requireDoubleSubmit ?? true;
  const cookieMap = parseCookieHeader(request.headers.get("cookie"));
  const cookieToken = cookieMap.get(CSRF_COOKIE_NAME) ?? "";
  const headerToken = request.headers.get(CSRF_HEADER_NAME) ?? "";

  if (!requireDoubleSubmit && !cookieToken) {
    return { ok: true };
  }

  if (!cookieToken || !headerToken) {
    return { ok: false, reason: "Missing CSRF token" };
  }

  if (!timingSafeEqualStr(cookieToken, headerToken)) {
    return { ok: false, reason: "Invalid CSRF token" };
  }

  return { ok: true };
}
