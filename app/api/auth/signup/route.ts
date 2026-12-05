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
import { hashPassword } from "@/lib/security/password";
import {
  enforceAuthRateLimit,
  enforceGeneralApiRateLimit,
  getClientIp,
} from "@/lib/security/rateLimit";
import { signupSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const generalLimited = await enforceGeneralApiRateLimit(request);
  if (generalLimited) return generalLimited;

  const csrf = verifyCsrf(request, { requireDoubleSubmit: false });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = signupSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const { name, email, password, universityId, departmentId, degreeLevel } =
    parsed.data;

  const ip = getClientIp(request);
  const rateLimited = await enforceAuthRateLimit("signup", ip, email);
  if (rateLimited) return rateLimited;

  const [university, department, existingUser] = await Promise.all([
    prisma.university.findUnique({ where: { id: universityId } }),
    prisma.department.findUnique({ where: { id: departmentId } }),
    prisma.user.findUnique({ where: { email }, select: { id: true } }),
  ]);

  if (!university) {
    return NextResponse.json(
      {
        error: "Validation failed",
        fieldErrors: { universityId: "Selected university was not found" },
      },
      { status: 400 }
    );
  }

  if (!department) {
    return NextResponse.json(
      {
        error: "Validation failed",
        fieldErrors: { departmentId: "Selected department was not found" },
      },
      { status: 400 }
    );
  }

  if (existingUser) {
    return NextResponse.json(
      { error: "An account with this email already exists" },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(password);

  // Role is always forced to STUDENT on signup regardless of input.
  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: "STUDENT",
      status: "ACTIVE",
      isDemo: false,
      universityId,
      departmentId,
      degreeLevel,
    },
    include: {
      university: { select: { id: true, code: true, name: true } },
      department: { select: { id: true, code: true, name: true } },
    },
  });

  const oldToken = extractSessionTokenFromRequest(request);
  const { rawToken, expiresAt } = await rotateSession(oldToken, user.id);
  const csrfToken = generateCsrfToken();

  const response = NextResponse.json(
    {
      user: serializeSafeUser(user),
      csrfToken,
    },
    { status: 201 }
  );
  setSessionCookie(response, rawToken, expiresAt);
  setCsrfCookie(response, csrfToken);
  return response;
}
