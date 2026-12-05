import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/lib/security/constants";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export async function getCsrfToken(): Promise<string> {
  const existing = readCookie(CSRF_COOKIE_NAME);
  if (existing) return existing;

  const res = await fetch("/api/auth/csrf", {
    method: "GET",
    credentials: "same-origin",
  });
  if (!res.ok) {
    throw new Error("Failed to obtain CSRF token");
  }
  const data = (await res.json()) as { csrfToken: string };
  return data.csrfToken;
}

export async function csrfFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);

  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const token = await getCsrfToken();
    headers.set(CSRF_HEADER_NAME, token);
  }

  return fetch(input, {
    ...init,
    headers,
    credentials: "same-origin",
  });
}
