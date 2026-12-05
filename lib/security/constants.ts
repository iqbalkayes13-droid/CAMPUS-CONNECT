export const SESSION_COOKIE_NAME = "cc_session";
export const CSRF_COOKIE_NAME = "cc_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";

export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes sliding
export const SESSION_ABSOLUTE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000; // 7 days absolute

export const BCRYPT_COST = 12;

export const RATE_LIMITS = {
  AUTH: {
    limit: 5,
    windowMs: 15 * 60 * 1000, // 5 per 15 minutes
  },
  MESSAGE: {
    limit: 10,
    windowMs: 60 * 1000, // 10 per minute
  },
  GENERAL_API: {
    limit: 120,
    windowMs: 60 * 1000, // 120 per minute
  },
} as const;
