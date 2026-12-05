import { execSync } from "child_process";
import { existsSync, rmSync } from "fs";
import path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TEST_DB_NAME = "test-hub.db";

vi.hoisted(() => {
  process.env.DATABASE_URL = `file:./${"test-hub.db"}`;
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {},
    push: () => {},
  }),
}));

import prisma from "@/lib/db";
import { rateLimiter } from "@/lib/adapters/rateLimiter";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/lib/security/constants";
import { hashPassword } from "@/lib/security/password";

import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as departmentsGet } from "@/app/api/hub/departments/route";
import {
  GET as deptThreadsGet,
  POST as deptThreadsPost,
} from "@/app/api/hub/departments/[code]/threads/route";
import { GET as threadGet } from "@/app/api/hub/threads/[threadId]/route";
import { POST as replyPost } from "@/app/api/hub/threads/[threadId]/replies/route";
import { POST as reportPost } from "@/app/api/hub/messages/[id]/report/route";
import { PATCH as moderatePatch } from "@/app/api/hub/messages/[id]/moderate/route";
import ThreadClient from "@/app/departments/[code]/threads/[threadId]/ThreadClient";

const TEST_DB_FILE = path.resolve(process.cwd(), "prisma", TEST_DB_NAME);

function cleanupTestDb() {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const file = `${TEST_DB_FILE}${suffix}`;
    if (existsSync(file)) rmSync(file, { force: true });
  }
}

function extractCookies(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    out[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
  }
  return out;
}

function cookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([, v]) => v !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("; ");
}

async function loginAs(email: string, password: string, ip: string) {
  const res = await loginPost(
    new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": ip,
      },
      body: JSON.stringify({ email, password }),
    })
  );
  expect(res.status).toBe(200);
  const cookies = extractCookies(res);
  return {
    cookies,
    cookieStr: cookieHeader(cookies),
    csrf: cookies[CSRF_COOKIE_NAME],
  };
}

let cseDeptId: string;
let bbaDeptId: string;
let diuStuId: string;
let spamStuId: string;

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
    env: { ...process.env, DATABASE_URL: `file:./${TEST_DB_NAME}` },
    stdio: "pipe",
  });

  const [diu, du, nsu] = await Promise.all([
    prisma.university.create({ data: { code: "DIU", name: "Daffodil International University" } }),
    prisma.university.create({ data: { code: "DU", name: "University of Dhaka" } }),
    prisma.university.create({ data: { code: "NSU", name: "North South University" } }),
  ]);

  const [cse, bba] = await Promise.all([
    prisma.department.create({ data: { code: "CSE", name: "Computer Science and Engineering" } }),
    prisma.department.create({ data: { code: "BBA", name: "Business Administration" } }),
  ]);
  cseDeptId = cse.id;
  bbaDeptId = bba.id;

  const pwHash = await hashPassword("HubPass#2026!");

  const s1 = await prisma.user.create({
    data: {
      email: "diu.cse@hub.edu",
      passwordHash: pwHash,
      name: "DIU CSE Student",
      role: "STUDENT",
      universityId: diu.id,
      departmentId: cseDeptId,
      degreeLevel: "BACHELORS",
    },
  });
  diuStuId = s1.id;

  await prisma.user.create({
    data: {
      email: "du.cse@hub.edu",
      passwordHash: pwHash,
      name: "DU CSE Student",
      role: "STUDENT",
      universityId: du.id,
      departmentId: cseDeptId,
      degreeLevel: "MASTERS",
    },
  });

  await prisma.user.create({
    data: {
      email: "nsu.bba@hub.edu",
      passwordHash: pwHash,
      name: "NSU BBA Student",
      role: "STUDENT",
      universityId: nsu.id,
      departmentId: bbaDeptId,
      degreeLevel: "BACHELORS",
    },
  });

  await prisma.user.create({
    data: {
      email: "admin@hub.edu",
      passwordHash: pwHash,
      name: "Admin Hub",
      role: "ADMIN",
      universityId: du.id,
      departmentId: cseDeptId,
      degreeLevel: "MASTERS",
    },
  });

  const spamUser = await prisma.user.create({
    data: {
      email: "spam.cse@hub.edu",
      passwordHash: pwHash,
      name: "Rate Limit Tester",
      role: "STUDENT",
      universityId: diu.id,
      departmentId: cseDeptId,
      degreeLevel: "BACHELORS",
    },
  });
  spamStuId = spamUser.id;
});

afterAll(async () => {
  await prisma.$disconnect();
  cleanupTestDb();
});

describe("Phase 5: Department Hub (Section 3.6 & Section 6)", () => {
  it("enforces login to read, own-department posting, admin override, badges, and newest-activity ordering", async () => {
    // Unauthenticated rejected with 401
    expect(
      (await departmentsGet(new Request("http://localhost:3000/api/hub/departments"))).status
    ).toBe(401);
    expect(
      (
        await deptThreadsGet(
          new Request("http://localhost:3000/api/hub/departments/CSE/threads"),
          { params: Promise.resolve({ code: "CSE" }) }
        )
      ).status
    ).toBe(401);

    const diuCse = await loginAs("diu.cse@hub.edu", "HubPass#2026!", "10.5.0.1");
    const duCse = await loginAs("du.cse@hub.edu", "HubPass#2026!", "10.5.0.2");
    const nsuBba = await loginAs("nsu.bba@hub.edu", "HubPass#2026!", "10.5.0.3");
    const admin = await loginAs("admin@hub.edu", "HubPass#2026!", "10.5.0.4");

    // DIU CSE student creates thread #1 in CSE
    const t1Res = await deptThreadsPost(
      new Request("http://localhost:3000/api/hub/departments/CSE/threads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: diuCse.cookieStr,
          [CSRF_HEADER_NAME]: diuCse.csrf,
        },
        body: JSON.stringify({
          title: "First CSE Thread",
          body: "Hello from DIU CSE!",
        }),
      }),
      { params: Promise.resolve({ code: "CSE" }) }
    );
    expect(t1Res.status).toBe(201);
    const t1 = ((await t1Res.json()) as { thread: { id: string; author: { universityCode: string; departmentCode: string; isAdmin: boolean } } }).thread;
    expect(t1.author.universityCode).toBe("DIU");
    expect(t1.author.departmentCode).toBe("CSE");
    expect(t1.author.isAdmin).toBe(false);

    // Ensure distinct timestamp for ordering test
    await new Promise((r) => setTimeout(r, 25));

    // DU CSE student creates thread #2 in CSE
    const t2Res = await deptThreadsPost(
      new Request("http://localhost:3000/api/hub/departments/CSE/threads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: duCse.cookieStr,
          [CSRF_HEADER_NAME]: duCse.csrf,
        },
        body: JSON.stringify({
          title: "Second CSE Thread",
          body: "Hello from DU CSE!",
        }),
      }),
      { params: Promise.resolve({ code: "CSE" }) }
    );
    expect(t2Res.status).toBe(201);
    const t2 = ((await t2Res.json()) as { thread: { id: string } }).thread;

    // Student cannot post in another department (DIU CSE -> BBA) -> 403
    const crossDeptThread = await deptThreadsPost(
      new Request("http://localhost:3000/api/hub/departments/BBA/threads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: diuCse.cookieStr,
          [CSRF_HEADER_NAME]: diuCse.csrf,
        },
        body: JSON.stringify({
          title: "Unauthorized BBA Thread",
          body: "Should be blocked",
        }),
      }),
      { params: Promise.resolve({ code: "BBA" }) }
    );
    expect(crossDeptThread.status).toBe(403);

    // Admin CAN post anywhere (CSE admin -> BBA) -> 201 with Admin badge
    const adminBbaRes = await deptThreadsPost(
      new Request("http://localhost:3000/api/hub/departments/BBA/threads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({
          title: "Admin Announcement in BBA",
          body: "Welcome BBA students.",
        }),
      }),
      { params: Promise.resolve({ code: "BBA" }) }
    );
    expect(adminBbaRes.status).toBe(201);
    const adminThread = ((await adminBbaRes.json()) as { thread: { id: string; author: { isAdmin: boolean } } }).thread;
    expect(adminThread.author.isAdmin).toBe(true);

    // DIU CSE student cannot reply in BBA thread -> 403
    const crossDeptReply = await replyPost(
      new Request(`http://localhost:3000/api/hub/threads/${adminThread.id}/replies`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: diuCse.cookieStr,
          [CSRF_HEADER_NAME]: diuCse.csrf,
        },
        body: JSON.stringify({ body: "Cross dept reply" }),
      }),
      { params: Promise.resolve({ threadId: adminThread.id }) }
    );
    expect(crossDeptReply.status).toBe(403);

    // Wait briefly then DU CSE replies to Thread #1 -> bumps Thread #1 to top!
    await new Promise((r) => setTimeout(r, 25));
    const replyRes = await replyPost(
      new Request(`http://localhost:3000/api/hub/threads/${t1.id}/replies`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: duCse.cookieStr,
          [CSRF_HEADER_NAME]: duCse.csrf,
        },
        body: JSON.stringify({ body: "Cross-university reply from DU!" }),
      }),
      { params: Promise.resolve({ threadId: t1.id }) }
    );
    expect(replyRes.status).toBe(201);

    // BBA student CAN read CSE threads (everyone logged in reads all channels)
    const bbaReadsCse = await deptThreadsGet(
      new Request("http://localhost:3000/api/hub/departments/CSE/threads", {
        headers: { Cookie: nsuBba.cookieStr },
      }),
      { params: Promise.resolve({ code: "CSE" }) }
    );
    expect(bbaReadsCse.status).toBe(200);
    const cseList = (await bbaReadsCse.json()) as {
      canPost: boolean;
      threads: Array<{ id: string; title: string }>;
    };
    expect(cseList.canPost).toBe(false);
    // Thread #1 bumped above Thread #2 because of newer reply activity
    expect(cseList.threads.map((t) => t.id)).toEqual([t1.id, t2.id]);
  });

  it("handles single report, rejects duplicate report, requires reason on hide, and redacts hidden body from students", async () => {
    const diuCse = await loginAs("diu.cse@hub.edu", "HubPass#2026!", "10.5.1.1");
    const nsuBba = await loginAs("nsu.bba@hub.edu", "HubPass#2026!", "10.5.1.2");
    const admin = await loginAs("admin@hub.edu", "HubPass#2026!", "10.5.1.3");

    const threadRes = await deptThreadsPost(
      new Request("http://localhost:3000/api/hub/departments/CSE/threads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: diuCse.cookieStr,
          [CSRF_HEADER_NAME]: diuCse.csrf,
        },
        body: JSON.stringify({
          title: "Moderation Target Thread",
          body: "Original thread starter",
        }),
      }),
      { params: Promise.resolve({ code: "CSE" }) }
    );
    const thread = ((await threadRes.json()) as { thread: { id: string } }).thread;

    const secretOffensiveBody = "SECRET_HIDDEN_TEXT_NEVER_SHOW_TO_STUDENTS";
    const replyRes = await replyPost(
      new Request(`http://localhost:3000/api/hub/threads/${thread.id}/replies`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: diuCse.cookieStr,
          [CSRF_HEADER_NAME]: diuCse.csrf,
        },
        body: JSON.stringify({ body: secretOffensiveBody }),
      }),
      { params: Promise.resolve({ threadId: thread.id }) }
    );
    const reply = ((await replyRes.json()) as { reply: { id: string } }).reply;

    // Report once -> 201
    const r1 = await reportPost(
      new Request(`http://localhost:3000/api/hub/messages/${reply.id}/report`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: nsuBba.cookieStr,
          [CSRF_HEADER_NAME]: nsuBba.csrf,
        },
        body: JSON.stringify({ reason: "Off-topic spam" }),
      }),
      { params: Promise.resolve({ id: reply.id }) }
    );
    expect(r1.status).toBe(201);

    // Duplicate report by same user -> 409
    const r2 = await reportPost(
      new Request(`http://localhost:3000/api/hub/messages/${reply.id}/report`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: nsuBba.cookieStr,
          [CSRF_HEADER_NAME]: nsuBba.csrf,
        },
        body: JSON.stringify({ reason: "Reporting again" }),
      }),
      { params: Promise.resolve({ id: reply.id }) }
    );
    expect(r2.status).toBe(409);

    // Non-admin cannot moderate -> 403
    const stuHide = await moderatePatch(
      new Request(`http://localhost:3000/api/hub/messages/${reply.id}/moderate`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: diuCse.cookieStr,
          [CSRF_HEADER_NAME]: diuCse.csrf,
        },
        body: JSON.stringify({ action: "HIDE", reason: "Not allowed" }),
      }),
      { params: Promise.resolve({ id: reply.id }) }
    );
    expect(stuHide.status).toBe(403);

    // Admin hide without reason -> 400
    const adminNoReason = await moderatePatch(
      new Request(`http://localhost:3000/api/hub/messages/${reply.id}/moderate`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({ action: "HIDE", reason: "   " }),
      }),
      { params: Promise.resolve({ id: reply.id }) }
    );
    expect(adminNoReason.status).toBe(400);

    // Admin hide with reason -> 200
    const adminHide = await moderatePatch(
      new Request(`http://localhost:3000/api/hub/messages/${reply.id}/moderate`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({
          action: "HIDE",
          reason: "Violates community policy",
        }),
      }),
      { params: Promise.resolve({ id: reply.id }) }
    );
    expect(adminHide.status).toBe(200);

    // Student reading thread NEVER receives hidden body
    const stuRead = await threadGet(
      new Request(`http://localhost:3000/api/hub/threads/${thread.id}`, {
        headers: { Cookie: nsuBba.cookieStr },
      }),
      { params: Promise.resolve({ threadId: thread.id }) }
    );
    expect(stuRead.status).toBe(200);
    const stuJsonText = await stuRead.text();
    expect(stuJsonText).not.toContain(secretOffensiveBody);
    const stuParsed = JSON.parse(stuJsonText) as {
      replies: Array<{ body: string; isRemoved: boolean }>;
    };
    expect(stuParsed.replies[0].body).toBe("Removed by moderator");
    expect(stuParsed.replies[0].isRemoved).toBe(true);

    // Admin reading thread DOES see original body & hiddenReason
    const adminRead = await threadGet(
      new Request(`http://localhost:3000/api/hub/threads/${thread.id}`, {
        headers: { Cookie: admin.cookieStr },
      }),
      { params: Promise.resolve({ threadId: thread.id }) }
    );
    expect(adminRead.status).toBe(200);
    const adminParsed = (await adminRead.json()) as {
      replies: Array<{ body: string; hiddenReason: string }>;
    };
    expect(adminParsed.replies[0].body).toBe(secretOffensiveBody);
    expect(adminParsed.replies[0].hiddenReason).toBe("Violates community policy");
  });

  it("enforces 10/min per-user posting rate limit (11th gets 429) and renders XSS payloads as escaped plain text", async () => {
    await rateLimiter.reset(`hub:post:user:${spamStuId}`);
    const spamAuth = await loginAs("spam.cse@hub.edu", "HubPass#2026!", "10.5.2.1");

    const threadRes = await deptThreadsPost(
      new Request("http://localhost:3000/api/hub/departments/CSE/threads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: spamAuth.cookieStr,
          [CSRF_HEADER_NAME]: spamAuth.csrf,
        },
        body: JSON.stringify({
          title: "<script>alert('xss-title')</script>",
          body: "<script>alert('xss-body')</script>",
        }),
      }),
      { params: Promise.resolve({ code: "CSE" }) }
    );
    expect(threadRes.status).toBe(201); // Post #1
    const createdThread = ((await threadRes.json()) as { thread: { id: string } }).thread;

    // Verify React SSR escapes <script> tags as plain text
    const html = renderToStaticMarkup(
      React.createElement(ThreadClient, {
        thread: {
          id: createdThread.id,
          departmentId: cseDeptId,
          parentId: null,
          title: "<script>alert('xss-title')</script>",
          body: "<script>alert('xss-body')</script>",
          status: "VISIBLE",
          isRemoved: false,
          hiddenReason: null,
          createdAt: new Date().toISOString(),
          author: {
            id: spamStuId,
            name: "Rate Limit Tester",
            role: "STUDENT",
            universityCode: "DIU",
            departmentCode: "CSE",
            isAdmin: false,
          },
          reportCount: 0,
          replyCount: 0,
          hasReported: false,
        },
        replies: [],
        canPost: true,
        canReport: true,
        isAdmin: false,
        userDepartmentCode: "CSE",
      })
    );
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;alert(&#x27;xss-body&#x27;)&lt;/script&gt;");

    // Posts #2 through #10 succeed (201)
    for (let i = 2; i <= 10; i++) {
      const r = await replyPost(
        new Request(`http://localhost:3000/api/hub/threads/${createdThread.id}/replies`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: spamAuth.cookieStr,
            [CSRF_HEADER_NAME]: spamAuth.csrf,
          },
          body: JSON.stringify({ body: `Message #${i}` }),
        }),
        { params: Promise.resolve({ threadId: createdThread.id }) }
      );
      expect(r.status).toBe(201);
    }

    // 11th post within 1 minute gets 429 + Retry-After
    const eleventh = await replyPost(
      new Request(`http://localhost:3000/api/hub/threads/${createdThread.id}/replies`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: spamAuth.cookieStr,
          [CSRF_HEADER_NAME]: spamAuth.csrf,
        },
        body: JSON.stringify({ body: "Message #11 should be throttled" }),
      }),
      { params: Promise.resolve({ threadId: createdThread.id }) }
    );
    expect(eleventh.status).toBe(429);
    expect(Number(eleventh.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);

    // Suspended user cannot post even in own department -> 403
    await prisma.user.update({
      where: { id: diuStuId },
      data: { status: "SUSPENDED" },
    });
    const diuAuth = await loginAs("diu.cse@hub.edu", "HubPass#2026!", "10.5.2.2").catch(
      () => null
    );
    // Suspended users are already blocked at login (403); verify existing session also denied by authorize()
    expect(diuAuth).toBeNull();
    const { authorize } = await import("@/lib/auth/authorize");
    expect(
      authorize(
        {
          id: diuStuId,
          role: "STUDENT",
          status: "SUSPENDED",
          departmentId: cseDeptId,
          universityId: "uni-1",
        },
        "hub:post",
        { departmentId: cseDeptId }
      )
    ).toBe(false);
  });
});
