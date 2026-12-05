import crypto from "crypto";
import { execSync } from "child_process";
import { existsSync, rmSync } from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DB_NAME = "test-auth.db";

vi.hoisted(() => {
  process.env.DATABASE_URL = `file:./${"test-auth.db"}`;
});

import prisma from "@/lib/db";
import { rateLimiter } from "@/lib/adapters/rateLimiter";
import { authorize, formatProfileBadge } from "@/lib/auth/authorize";
import {
  getSessionFromToken,
  hashSessionToken,
} from "@/lib/auth/session";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME, SESSION_COOKIE_NAME } from "@/lib/security/constants";
import { getSecurityHeaders } from "@/lib/security/headers";
import { isSafeHttpUrl } from "@/lib/security/validation";
import { proxy } from "@/proxy";

import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { GET as profileGet, PATCH as profilePatch } from "@/app/api/profile/route";
import { PATCH as rolePatch } from "@/app/api/admin/users/[id]/role/route";

const TEST_DB_FILE = path.resolve(process.cwd(), "prisma", TEST_DB_NAME);

function cleanupTestDb() {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const file = `${TEST_DB_FILE}${suffix}`;
    if (existsSync(file)) {
      rmSync(file, { force: true });
    }
  }
}

function extractCookiesFromResponse(res: Response): Record<string, string> {
  const result: Record<string, string> = {};
  const setCookies = res.headers.getSetCookie();
  for (const line of setCookies) {
    const [pair] = line.split(";");
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const name = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    result[name] = val;
  }
  return result;
}

function buildCookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([, v]) => v !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("; ");
}

let uniDiuId: string;
let uniDuId: string;
let deptCseId: string;
let deptBbaId: string;
let adminId: string;
let organizerId: string;

beforeAll(async () => {
  cleanupTestDb();

  const prismaBin = path.resolve(
    process.cwd(),
    "node_modules",
    ".bin",
    process.platform === "win32" ? "prisma.cmd" : "prisma"
  );
  execSync(`"${prismaBin}" migrate deploy`, {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL: `file:./${TEST_DB_NAME}`,
    },
    stdio: "pipe",
  });

  const diu = await prisma.university.create({
    data: { code: "DIU", name: "Daffodil International University" },
  });
  const du = await prisma.university.create({
    data: { code: "DU", name: "University of Dhaka" },
  });
  uniDiuId = diu.id;
  uniDuId = du.id;

  const cse = await prisma.department.create({
    data: { code: "CSE", name: "Computer Science and Engineering" },
  });
  const bba = await prisma.department.create({
    data: { code: "BBA", name: "Business Administration" },
  });
  deptCseId = cse.id;
  deptBbaId = bba.id;

  const { hashPassword } = await import("@/lib/security/password");
  const pwHash = await hashPassword("StrongPass#2026!");

  const admin = await prisma.user.create({
    data: {
      email: "admin@campus.edu",
      passwordHash: pwHash,
      name: "Admin User",
      role: "ADMIN",
      universityId: uniDuId,
      departmentId: deptCseId,
      degreeLevel: "MASTERS",
      status: "ACTIVE",
    },
  });
  adminId = admin.id;

  const organizer = await prisma.user.create({
    data: {
      email: "organizer@campus.edu",
      passwordHash: pwHash,
      name: "Organizer User",
      role: "ORGANIZER",
      universityId: uniDiuId,
      departmentId: deptCseId,
      degreeLevel: "BACHELORS",
      status: "ACTIVE",
    },
  });
  organizerId = organizer.id;
});

afterAll(async () => {
  await prisma.$disconnect();
  cleanupTestDb();
});

beforeEach(async () => {
  await rateLimiter.reset("auth:login:ip:10.0.0.1");
  await rateLimiter.reset("auth:login:ip:10.0.0.2");
  await rateLimiter.reset("auth:login:ip:10.0.0.3");
  await rateLimiter.reset("auth:login:ip:127.0.0.1");
  await rateLimiter.reset("auth:signup:ip:10.0.0.5");
  await rateLimiter.reset("auth:signup:ip:127.0.0.1");
});

describe("Security baseline & Profile (Sections 1 & 3.1)", () => {
  it("rejects common passwords, short passwords, unsafe URLs, and unknown signup fields like role", async () => {
    expect(isSafeHttpUrl("https://campus.edu/rulebook.pdf")).toBe(true);
    expect(isSafeHttpUrl("http://localhost:3000")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBe(false);

    const shortPwRes = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.11",
        },
        body: JSON.stringify({
          name: "Test Student",
          email: "short@campus.edu",
          password: "short",
          universityId: uniDiuId,
          departmentId: deptCseId,
          degreeLevel: "BACHELORS",
        }),
      })
    );
    expect(shortPwRes.status).toBe(400);

    const commonPwRes = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.12",
        },
        body: JSON.stringify({
          name: "Test Student",
          email: "common@campus.edu",
          password: "password1234",
          universityId: uniDiuId,
          departmentId: deptCseId,
          degreeLevel: "BACHELORS",
        }),
      })
    );
    expect(commonPwRes.status).toBe(400);

    const roleInjectRes = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.13",
        },
        body: JSON.stringify({
          name: "Sneaky Student",
          email: "sneaky@campus.edu",
          password: "ValidUniquePassword#99",
          universityId: uniDiuId,
          departmentId: deptCseId,
          degreeLevel: "BACHELORS",
          role: "ADMIN",
        }),
      })
    );
    expect(roleInjectRes.status).toBe(400);
  });

  it("hashes session tokens in DB, supports sliding/absolute expiry, and invalidates cookie on logout", async () => {
    const signupRes = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.20",
        },
        body: JSON.stringify({
          name: "Ayesha Rahman",
          email: "Ayesha@Campus.EDU",
          password: "UniqueStudentPass#2026",
          universityId: uniDiuId,
          departmentId: deptCseId,
          degreeLevel: "BACHELORS",
        }),
      })
    );
    expect(signupRes.status).toBe(201);
    const signupBody = (await signupRes.json()) as {
      user: { email: string; role: string; badge: string };
      csrfToken: string;
    };
    expect(signupBody.user.email).toBe("ayesha@campus.edu");
    expect(signupBody.user.role).toBe("STUDENT");
    expect(signupBody.user.badge).toBe("DIU - CSE - Bachelor's");

    const cookies = extractCookiesFromResponse(signupRes);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    const csrfToken = cookies[CSRF_COOKIE_NAME];
    expect(rawToken).toBeTruthy();
    expect(csrfToken).toBeTruthy();

    // Only SHA-256 hash is stored in DB, never the raw token
    const storedByRaw = await prisma.session.findUnique({
      where: { tokenHash: rawToken },
    });
    expect(storedByRaw).toBeNull();
    const expectedHash = hashSessionToken(rawToken);
    const storedByHash = await prisma.session.findUnique({
      where: { tokenHash: expectedHash },
    });
    expect(storedByHash).not.toBeNull();

    // Sliding expiry advances lastActiveAt
    const plus10Min = new Date(storedByHash!.lastActiveAt.getTime() + 10 * 60 * 1000);
    const activeUser = await getSessionFromToken(rawToken, { now: plus10Min });
    expect(activeUser).not.toBeNull();
    expect(activeUser?.sessionLastActiveAt.getTime()).toBe(plus10Min.getTime());

    // Logout requires CSRF token
    const noCsrfLogout = await logoutPost(
      new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: {
          Cookie: buildCookieHeader(cookies),
        },
      })
    );
    expect(noCsrfLogout.status).toBe(403);

    // Valid logout deletes DB session row and invalidates old cookie -> 401
    const logoutRes = await logoutPost(
      new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: {
          Cookie: buildCookieHeader(cookies),
          [CSRF_HEADER_NAME]: csrfToken,
        },
      })
    );
    expect(logoutRes.status).toBe(200);

    const afterLogoutMe = await meGet(
      new Request("http://localhost:3000/api/auth/me", {
        method: "GET",
        headers: {
          Cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: rawToken }),
        },
      })
    );
    expect(afterLogoutMe.status).toBe(401);
  });

  it("expires sessions after 30-min idle timeout or 7-day absolute timeout", async () => {
    const loginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.21",
        },
        body: JSON.stringify({
          email: "organizer@campus.edu",
          password: "StrongPass#2026!",
        }),
      })
    );
    expect(loginRes.status).toBe(200);
    const cookies = extractCookiesFromResponse(loginRes);
    const rawToken = cookies[SESSION_COOKIE_NAME];

    // Idle > 30 min expires and deletes row
    const idleExpiredAt = new Date(Date.now() + 31 * 60 * 1000);
    const expiredSession = await getSessionFromToken(rawToken, { now: idleExpiredAt });
    expect(expiredSession).toBeNull();

    // Login again and test 7-day absolute expiry even with recent lastActiveAt
    const loginRes2 = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.22",
        },
        body: JSON.stringify({
          email: "organizer@campus.edu",
          password: "StrongPass#2026!",
        }),
      })
    );
    const rawToken2 = extractCookiesFromResponse(loginRes2)[SESSION_COOKIE_NAME];
    const hash2 = hashSessionToken(rawToken2);
    const day8 = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    await prisma.session.update({
      where: { tokenHash: hash2 },
      data: { lastActiveAt: day8 },
    });
    const absExpired = await getSessionFromToken(rawToken2, { now: day8 });
    expect(absExpired).toBeNull();
  });

  it("rotates session on login and rejects CSRF origin mismatch", async () => {
    const firstLogin = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.23",
        },
        body: JSON.stringify({
          email: "organizer@campus.edu",
          password: "StrongPass#2026!",
        }),
      })
    );
    expect(firstLogin.status).toBe(200);
    const firstCookies = extractCookiesFromResponse(firstLogin);
    const oldToken = firstCookies[SESSION_COOKIE_NAME];

    const secondLogin = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.24",
          Cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: oldToken }),
        },
        body: JSON.stringify({
          email: "organizer@campus.edu",
          password: "StrongPass#2026!",
        }),
      })
    );
    expect(secondLogin.status).toBe(200);
    const newToken = extractCookiesFromResponse(secondLogin)[SESSION_COOKIE_NAME];
    expect(newToken).not.toBe(oldToken);

    // Old token must now be invalid (401)
    const oldCheck = await meGet(
      new Request("http://localhost:3000/api/auth/me", {
        method: "GET",
        headers: {
          Cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: oldToken }),
        },
      })
    );
    expect(oldCheck.status).toBe(401);

    // Cross-origin login rejected with 403
    const evilOriginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "localhost:3000",
          Origin: "https://evil.example",
          "x-forwarded-for": "10.0.0.25",
        },
        body: JSON.stringify({
          email: "organizer@campus.edu",
          password: "StrongPass#2026!",
        }),
      })
    );
    expect(evilOriginRes.status).toBe(403);
  });

  it("rate-limits login on the 6th attempt with 429 and Retry-After", async () => {
    const targetEmail = "ratelimit-target@campus.edu";

    for (let attempt = 1; attempt <= 5; attempt++) {
      const res = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.0.0.1",
          },
          body: JSON.stringify({
            email: targetEmail,
            password: "WrongPassword#123",
          }),
        })
      );
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: string };
      expect(body.error).toBe("Invalid email or password");
    }

    // 6th attempt from same IP gets 429 + Retry-After
    const sixthSameIp = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.1",
        },
        body: JSON.stringify({
          email: "other@campus.edu",
          password: "WrongPassword#123",
        }),
      })
    );
    expect(sixthSameIp.status).toBe(429);
    expect(Number(sixthSameIp.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);

    // 6th attempt for same account from a different IP ALSO gets 429
    const sixthSameAccount = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.2",
        },
        body: JSON.stringify({
          email: targetEmail,
          password: "WrongPassword#123",
        }),
      })
    );
    expect(sixthSameAccount.status).toBe(429);
    expect(Number(sixthSameAccount.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
  });

  it("updates profile fields cleanly and blocks role injection on profile update", async () => {
    const loginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.30",
        },
        body: JSON.stringify({
          email: "ayesha@campus.edu",
          password: "UniqueStudentPass#2026",
        }),
      })
    );
    expect(loginRes.status).toBe(200);
    const cookies = extractCookiesFromResponse(loginRes);
    const csrfToken = cookies[CSRF_COOKIE_NAME];

    // Role field rejected by strict Zod schema
    const roleInjectProfile = await profilePatch(
      new Request("http://localhost:3000/api/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: buildCookieHeader(cookies),
          [CSRF_HEADER_NAME]: csrfToken,
        },
        body: JSON.stringify({
          name: "Ayesha Updated",
          universityId: uniDuId,
          departmentId: deptBbaId,
          degreeLevel: "MASTERS",
          role: "ADMIN",
        }),
      })
    );
    expect(roleInjectProfile.status).toBe(400);

    // Valid profile update
    const validUpdate = await profilePatch(
      new Request("http://localhost:3000/api/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: buildCookieHeader(cookies),
          [CSRF_HEADER_NAME]: csrfToken,
        },
        body: JSON.stringify({
          name: "Ayesha Rahman M.",
          universityId: uniDuId,
          departmentId: deptBbaId,
          degreeLevel: "MASTERS",
        }),
      })
    );
    expect(validUpdate.status).toBe(200);
    const updatedBody = (await validUpdate.json()) as {
      user: { name: string; badge: string; role: string };
    };
    expect(updatedBody.user.name).toBe("Ayesha Rahman M.");
    expect(updatedBody.user.badge).toBe("DU - BBA - Master's");
    expect(updatedBody.user.role).toBe("STUDENT");

    const getRes = await profileGet(
      new Request("http://localhost:3000/api/profile", {
        method: "GET",
        headers: { Cookie: buildCookieHeader(cookies) },
      })
    );
    expect(getRes.status).toBe(200);
  });

  it("enforces central authorize() RBAC matrix and rotates sessions on admin role change", async () => {
    const studentPolicyUser = {
      id: "stu-1",
      role: "STUDENT",
      status: "ACTIVE",
      departmentId: deptCseId,
      universityId: uniDiuId,
    };
    const organizerPolicyUser = {
      id: "org-1",
      role: "ORGANIZER",
      status: "ACTIVE",
      departmentId: deptCseId,
      universityId: uniDiuId,
    };
    const adminPolicyUser = {
      id: "adm-1",
      role: "ADMIN",
      status: "ACTIVE",
      departmentId: deptCseId,
      universityId: uniDuId,
    };
    const suspendedPolicyUser = {
      ...studentPolicyUser,
      status: "SUSPENDED",
    };

    // Deny by default for null user on private/mutating actions
    expect(authorize(null, "event:read", { status: "PUBLISHED" })).toBe(true);
    expect(authorize(null, "event:read", { status: "PENDING_APPROVAL" })).toBe(false);
    expect(authorize(null, "event:create")).toBe(false);
    expect(authorize(null, "hub:read")).toBe(false);

    // Student vs Organizer vs Admin matrix
    expect(authorize(studentPolicyUser, "event:create")).toBe(false);
    expect(authorize(studentPolicyUser, "user:change_role")).toBe(false);
    expect(authorize(studentPolicyUser, "hub:read")).toBe(true);
    expect(authorize(studentPolicyUser, "hub:post", { departmentId: deptCseId })).toBe(true);
    expect(authorize(studentPolicyUser, "hub:post", { departmentId: deptBbaId })).toBe(false);

    expect(authorize(organizerPolicyUser, "event:create")).toBe(true);
    expect(
      authorize(organizerPolicyUser, "event:update", {
        organizerId: "org-1",
        status: "DRAFT",
      })
    ).toBe(true);
    expect(
      authorize(organizerPolicyUser, "event:update", {
        organizerId: "org-2",
        status: "DRAFT",
      })
    ).toBe(false); // IDOR blocked
    expect(authorize(organizerPolicyUser, "event:approve")).toBe(false);
    expect(authorize(organizerPolicyUser, "user:change_role")).toBe(false);

    expect(authorize(adminPolicyUser, "event:approve")).toBe(true);
    expect(authorize(adminPolicyUser, "user:change_role")).toBe(true);
    expect(authorize(adminPolicyUser, "hub:post", { departmentId: deptBbaId })).toBe(true);
    expect(authorize(adminPolicyUser, "hub:moderate")).toBe(true);
    expect(authorize(adminPolicyUser, "audit:read")).toBe(true);

    // Suspended user blocked from mutations
    expect(authorize(suspendedPolicyUser, "hub:post", { departmentId: deptCseId })).toBe(false);
    expect(authorize(suspendedPolicyUser, "event:register")).toBe(false);
    expect(authorize(suspendedPolicyUser, "profile:update", { userId: "stu-1" })).toBe(false);

    // Endpoint RBAC for PATCH /api/admin/users/[id]/role
    const studentLogin = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.40",
        },
        body: JSON.stringify({
          email: "ayesha@campus.edu",
          password: "UniqueStudentPass#2026",
        }),
      })
    );
    const studentCookies = extractCookiesFromResponse(studentLogin);
    const studentUser = await prisma.user.findUniqueOrThrow({
      where: { email: "ayesha@campus.edu" },
    });

    // Unauthenticated -> 401
    const unauthRole = await rolePatch(
      new Request(`http://localhost:3000/api/admin/users/${studentUser.id}/role`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: buildCookieHeader({ [CSRF_COOKIE_NAME]: "abc" }),
          [CSRF_HEADER_NAME]: "abc",
        },
        body: JSON.stringify({ role: "ORGANIZER" }),
      }),
      { params: Promise.resolve({ id: studentUser.id }) }
    );
    expect(unauthRole.status).toBe(401);

    // Student cannot promote -> 403
    const studentForbidden = await rolePatch(
      new Request(`http://localhost:3000/api/admin/users/${studentUser.id}/role`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: buildCookieHeader(studentCookies),
          [CSRF_HEADER_NAME]: studentCookies[CSRF_COOKIE_NAME],
        },
        body: JSON.stringify({ role: "ADMIN" }),
      }),
      { params: Promise.resolve({ id: studentUser.id }) }
    );
    expect(studentForbidden.status).toBe(403);

    // Organizer cannot promote -> 403
    const orgLogin = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.41",
        },
        body: JSON.stringify({
          email: "organizer@campus.edu",
          password: "StrongPass#2026!",
        }),
      })
    );
    const orgCookies = extractCookiesFromResponse(orgLogin);
    const orgForbidden = await rolePatch(
      new Request(`http://localhost:3000/api/admin/users/${organizerId}/role`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: buildCookieHeader(orgCookies),
          [CSRF_HEADER_NAME]: orgCookies[CSRF_COOKIE_NAME],
        },
        body: JSON.stringify({ role: "ADMIN" }),
      }),
      { params: Promise.resolve({ id: organizerId }) }
    );
    expect(orgForbidden.status).toBe(403);

    // Admin promotes student -> 200, writes audit log, and invalidates student's old session
    const adminLogin = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.42",
        },
        body: JSON.stringify({
          email: "admin@campus.edu",
          password: "StrongPass#2026!",
        }),
      })
    );
    const adminCookies = extractCookiesFromResponse(adminLogin);
    const adminSuccess = await rolePatch(
      new Request(`http://localhost:3000/api/admin/users/${studentUser.id}/role`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: buildCookieHeader(adminCookies),
          [CSRF_HEADER_NAME]: adminCookies[CSRF_COOKIE_NAME],
        },
        body: JSON.stringify({ role: "ORGANIZER" }),
      }),
      { params: Promise.resolve({ id: studentUser.id }) }
    );
    expect(adminSuccess.status).toBe(200);

    // Old student session cookie must now be 401 (rotated/revoked on role change)
    const staleStudentMe = await meGet(
      new Request("http://localhost:3000/api/auth/me", {
        method: "GET",
        headers: { Cookie: buildCookieHeader(studentCookies) },
      })
    );
    expect(staleStudentMe.status).toBe(401);

    const audit = await prisma.auditLog.findFirst({
      where: {
        actorId: adminId,
        action: "USER_ROLE_CHANGED",
        entityId: studentUser.id,
      },
    });
    expect(audit).not.toBeNull();
  });

  it("sets strict security headers including CSP, frame-ancestors none, nosniff, and HSTS in prod", () => {
    const prodHeaders = getSecurityHeaders({
      nonce: crypto.randomUUID(),
      isDev: false,
      isProd: true,
    });
    expect(prodHeaders["X-Content-Type-Options"]).toBe("nosniff");
    expect(prodHeaders["X-Frame-Options"]).toBe("DENY");
    expect(prodHeaders["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(prodHeaders["Strict-Transport-Security"]).toContain("max-age=");
    expect(prodHeaders["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(prodHeaders["Content-Security-Policy"]).toContain("object-src 'none'");
    expect(prodHeaders["Content-Security-Policy"]).not.toContain("unsafe-eval");

    const proxyRes = proxy(new NextRequest("http://localhost:3000/login"));
    expect(proxyRes.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(proxyRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(proxyRes.cookies.get(CSRF_COOKIE_NAME)?.value).toBeTruthy();

    expect(
      formatProfileBadge({
        universityCode: "DIU",
        departmentCode: "CSE",
        degreeLevel: "BACHELORS",
      })
    ).toBe("DIU - CSE - Bachelor's");
  });
});
