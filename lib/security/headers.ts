export interface SecurityHeaderOptions {
  nonce?: string;
  isDev?: boolean;
  isProd?: boolean;
}

export function buildCspHeader(options: SecurityHeaderOptions = {}): string {
  const isDev = options.isDev ?? process.env.NODE_ENV === "development";
  const isProd = options.isProd ?? process.env.NODE_ENV === "production";
  const noncePart = options.nonce ? ` 'nonce-${options.nonce}' 'strict-dynamic'` : "";
  const devEval = isDev ? " 'unsafe-eval'" : "";

  const directives = [
    "default-src 'self'",
    `script-src 'self'${noncePart}${devEval}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  if (isProd) {
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}

export function getSecurityHeaders(
  options: SecurityHeaderOptions = {}
): Record<string, string> {
  const isProd = options.isProd ?? process.env.NODE_ENV === "production";

  const headers: Record<string, string> = {
    "Content-Security-Policy": buildCspHeader(options),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  };

  if (isProd) {
    headers["Strict-Transport-Security"] =
      "max-age=63072000; includeSubDomains; preload";
  }

  return headers;
}
