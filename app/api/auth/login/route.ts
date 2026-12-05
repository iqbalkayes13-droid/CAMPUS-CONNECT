import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import {
  extractSessionTokenFromRequest,
  rotateSession,
  setSessionCookie,
} from "@/lib/auth/session";
import {
  formatZodError,
  parseJsonBody,
  serializeSafeUser,
} from "@/lib/http/responses";
import { generateCsrfToken, setCsrfCookie, verifyCsrf } from "@/lib/security/csrf";
import { verifyDummyPassword, verifyPassword } from "@/lib/security/password";
import {
  enforceAuthRateLimit,
  enforceGeneralApiRateLimit,
  getClientIp,
} from "@/lib/security/rateLimit";
import { loginSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const generalLimited = await enforceGeneralApiRateLimit(request);
  if (generalLimited) return generalLimited;

  const csrf = verifyCsrf(request, { requireDoubleSubmit: false });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = loginSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const { email, password } = parsed.data;
  const ip = getClientIp(request);
  const rateLimited = await enforceAuthRateLimit("login", ip, email);
  if (rateLimited) return rateLimited;

  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      university: { select: { id: true, code: true, name: true } },
      department: { select: { id: true, code: true, name: true } },
    },
  });

  if (!user) {
    await verifyDummyPassword(password);
    return NextResponse.json(
      { error: "Invalid email or password" },
      { status: 401 }
    );
  }

  const passwordValid = await verifyPassword(password, user.passwordHash);
  if (!passwordValid) {
    return NextResponse.json(
      { error: "Invalid email or password" },
      { status: 401 }
    );
  }

  if (user.status === "SUSPENDED") {
    return NextResponse.json(
      { error: "This account has been suspended" },
      { status: 403 }
    );
  }

  const oldToken = extractSessionTokenFromRequest(request);
  const { rawToken, expiresAt } = await rotateSession(oldToken, user.id);
  const csrfToken = generateCsrfToken();

  const response = NextResponse.json(
    {
      user: serializeSafeUser(user),
      csrfToken,
    },
    { status: 200 }
  );
  setSessionCookie(response, rawToken, expiresAt);
  setCsrfCookie(response, csrfToken);
  return response;
}
