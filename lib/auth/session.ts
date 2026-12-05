import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import {
  SESSION_ABSOLUTE_TIMEOUT_MS,
  SESSION_COOKIE_NAME,
  SESSION_IDLE_TIMEOUT_MS,
} from "@/lib/security/constants";
import { parseCookieHeader } from "@/lib/security/csrf";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  degreeLevel: string;
  universityId: string;
  departmentId: string;
  university: {
    id: string;
    code: string;
    name: string;
  };
  department: {
    id: string;
    code: string;
    name: string;
  };
  sessionId: string;
  sessionCreatedAt: Date;
  sessionLastActiveAt: Date;
  sessionExpiresAt: Date;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function createSession(
  userId: string,
  now: Date = new Date()
): Promise<{
  rawToken: string;
  expiresAt: Date;
  sessionId: string;
}> {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(now.getTime() + SESSION_ABSOLUTE_TIMEOUT_MS);

  const session = await prisma.session.create({
    data: {
      tokenHash,
      userId,
      createdAt: now,
      lastActiveAt: now,
      expiresAt,
    },
  });

  return { rawToken, expiresAt, sessionId: session.id };
}

export function setSessionCookie(
  response: NextResponse,
  rawToken: string,
  expiresAt: Date
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

export async function deleteSessionByToken(rawToken: string): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await prisma.session.deleteMany({
    where: { tokenHash },
  });
}

export async function rotateSession(
  oldRawToken: string | null,
  userId: string,
  now: Date = new Date()
): Promise<{
  rawToken: string;
  expiresAt: Date;
  sessionId: string;
}> {
  if (oldRawToken) {
    await deleteSessionByToken(oldRawToken);
  }
  return createSession(userId, now);
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await prisma.session.deleteMany({
    where: { userId },
  });
}

export async function getSessionFromToken(
  rawToken: string,
  options: { now?: Date } = {}
): Promise<AuthenticatedUser | null> {
  if (!rawToken) return null;

  const now = options.now ?? new Date();
  const tokenHash = hashSessionToken(rawToken);

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          degreeLevel: true,
          universityId: true,
          departmentId: true,
          university: {
            select: { id: true, code: true, name: true },
          },
          department: {
            select: { id: true, code: true, name: true },
          },
        },
      },
    },
  });

  if (!session) {
    return null;
  }

  const isAbsoluteExpired = now.getTime() > session.expiresAt.getTime();
  const isIdleExpired =
    now.getTime() - session.lastActiveAt.getTime() > SESSION_IDLE_TIMEOUT_MS;

  if (isAbsoluteExpired || isIdleExpired) {
    await prisma.session.deleteMany({ where: { id: session.id } });
    return null;
  }

  const updated = await prisma.session.update({
    where: { id: session.id },
    data: { lastActiveAt: now },
  });

  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
    status: session.user.status,
    degreeLevel: session.user.degreeLevel,
    universityId: session.user.universityId,
    departmentId: session.user.departmentId,
    university: session.user.university,
    department: session.user.department,
    sessionId: session.id,
    sessionCreatedAt: session.createdAt,
    sessionLastActiveAt: updated.lastActiveAt,
    sessionExpiresAt: session.expiresAt,
  };
}

export function extractSessionTokenFromRequest(request: Request): string | null {
  const cookieMap = parseCookieHeader(request.headers.get("cookie"));
  return cookieMap.get(SESSION_COOKIE_NAME) ?? null;
}

export async function getCurrentUser(
  request?: Request
): Promise<AuthenticatedUser | null> {
  if (request) {
    const rawToken = extractSessionTokenFromRequest(request);
    if (!rawToken) return null;
    return getSessionFromToken(rawToken);
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;
  return getSessionFromToken(rawToken);
}
