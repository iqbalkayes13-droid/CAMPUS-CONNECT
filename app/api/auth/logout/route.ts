import { NextResponse } from "next/server";
import {
  clearSessionCookie,
  deleteSessionByToken,
  extractSessionTokenFromRequest,
} from "@/lib/auth/session";
import { verifyCsrf } from "@/lib/security/csrf";

export async function POST(request: Request) {
  const csrf = verifyCsrf(request, { requireDoubleSubmit: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const rawToken = extractSessionTokenFromRequest(request);
  if (rawToken) {
    await deleteSessionByToken(rawToken);
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearSessionCookie(response);
  return response;
}
