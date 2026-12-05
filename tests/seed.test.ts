import { execSync } from "child_process";
import { existsSync, rmSync } from "fs";
import path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TEST_DB_NAME = "test-seed.db";

vi.hoisted(() => {
  process.env.DATABASE_URL = `file:./${"test-seed.db"}`;
  process.env.DEMO_STUDENT_PASSWORD = "SeedTestStudent#2026";
  process.env.DEMO_ORGANIZER_PASSWORD = "SeedTestOrganizer#2026";
  process.env.DEMO_ADMIN_PASSWORD = "SeedTestAdmin#2026";
});

import prisma from "@/lib/db";
import EventCard from "@/components/EventCard";
import { CSRF_COOKIE_NAME } from "@/lib/security/constants";
import { runSeed } from "@/prisma/seed";

import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as profileGet } from "@/app/api/profile/route";
import { GET as eventsGet } from "@/app/api/events/route";
import { GET as adminEventsGet } from "@/app/api/admin/events/route";
import { GET as cseThreadsGet } from "@/app/api/hub/departments/[code]/threads/route";
import { GET as threadDetailGet } from "@/app/api/hub/threads/[threadId]/route";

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

async function loginAccount(email: string, password: string, ip: string) {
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
  expect(cookies[CSRF_COOKIE_NAME]).toBeTruthy();
  return cookieHeader(cookies);
}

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

  // Run seed twice to prove idempotency
  await runSeed();
  await runSeed();
});

afterAll(async () => {
  await prisma.$disconnect();
  cleanupTestDb();
});

describe("Section 5 & 6: Full Seed Verification & Event Title XSS Escaping", () => {
  it("refuses to run seed in NODE_ENV=production without ALLOW_DEMO_SEED=true", async () => {
    try {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("ALLOW_DEMO_SEED", "false");
      await expect(runSeed()).rejects.toThrow(/ALLOW_DEMO_SEED=true/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("seeds all required universities, departments, events, messages, reports, and registrations idempotently", async () => {
    expect(await prisma.university.count()).toBe(6);
    expect(await prisma.department.count()).toBe(6);
    expect(await prisma.event.count()).toBe(18);

    const published = await prisma.event.findMany({
      where: { status: "PUBLISHED" },
      include: { department: true, hostUniversity: true },
    });
    expect(published).toHaveLength(12);
    expect(new Set(published.map((e) => e.department.code)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(published.map((e) => e.hostUniversity.code)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(published.map((e) => e.eventType)).size).toBe(4);
    expect(new Set(published.map((e) => e.mode)).size).toBe(2);
    expect(published.some((e) => e.registrationFee === 0)).toBe(true);
    expect(published.some((e) => e.registrationFee > 0)).toBe(true);

    const now = Date.now();
    const pastEvents = published.filter((e) => e.eventStart.getTime() < now);
    expect(pastEvents).toHaveLength(2);

    expect(await prisma.event.count({ where: { status: "PENDING_APPROVAL" } })).toBe(3);
    expect(await prisma.event.count({ where: { status: "REJECTED" } })).toBe(1);
    expect(await prisma.event.count({ where: { status: "DRAFT" } })).toBe(1);
    expect(await prisma.event.count({ where: { status: "CANCELLED" } })).toBe(1);

    const threads = await prisma.departmentMessage.findMany({
      where: { parentId: null },
    });
    expect(threads.length).toBeGreaterThanOrEqual(4);

    const replies = await prisma.departmentMessage.findMany({
      where: { parentId: { not: null } },
    });
    expect(replies.length).toBeGreaterThanOrEqual(12);

    expect(await prisma.departmentMessage.count({ where: { status: "HIDDEN" } })).toBe(1);
    expect(await prisma.messageReport.count()).toBeGreaterThanOrEqual(1);

    // Cross-university CSE thread includes DIU, DU, NSU participants
    const cseThreadMsgs = await prisma.departmentMessage.findMany({
      where: { OR: [{ id: "seed-thread-cse-1" }, { parentId: "seed-thread-cse-1" }] },
      include: { author: { include: { university: true } } },
    });
    const uniCodes = new Set(cseThreadMsgs.map((m) => m.author.university.code));
    expect(uniCodes.has("DIU")).toBe(true);
    expect(uniCodes.has("DU")).toBe(true);
    expect(uniCodes.has("NSU")).toBe(true);
  });

  it("allows all 5 demo accounts to log in and renders their seeded views accurately", async () => {
    const stu1Cookie = await loginAccount(
      "student1@campusconnect.edu",
      process.env.DEMO_STUDENT_PASSWORD!,
      "10.6.0.1"
    );
    const stu2Cookie = await loginAccount(
      "student2@campusconnect.edu",
      process.env.DEMO_STUDENT_PASSWORD!,
      "10.6.0.2"
    );
    const stu3Cookie = await loginAccount(
      "student3@campusconnect.edu",
      process.env.DEMO_STUDENT_PASSWORD!,
      "10.6.0.3"
    );
    const orgCookie = await loginAccount(
      "organizer1@campusconnect.edu",
      process.env.DEMO_ORGANIZER_PASSWORD!,
      "10.6.0.4"
    );
    const adminCookie = await loginAccount(
      "admin1@campusconnect.edu",
      process.env.DEMO_ADMIN_PASSWORD!,
      "10.6.0.5"
    );

    // Profile badges for student1, student2, student3, organizer1
    const p1 = (await (
      await profileGet(
        new Request("http://localhost:3000/api/profile", {
          headers: { Cookie: stu1Cookie },
        })
      )
    ).json()) as { user: { badge: string } };
    expect(p1.user.badge).toBe("DIU - CSE - Bachelor's");

    const p2 = (await (
      await profileGet(
        new Request("http://localhost:3000/api/profile", {
          headers: { Cookie: stu2Cookie },
        })
      )
    ).json()) as { user: { badge: string } };
    expect(p2.user.badge).toBe("DU - CSE - Master's");

    const p3 = (await (
      await profileGet(
        new Request("http://localhost:3000/api/profile", {
          headers: { Cookie: stu3Cookie },
        })
      )
    ).json()) as { user: { badge: string } };
    expect(p3.user.badge).toBe("NSU - BBA - Bachelor's");

    const pOrg = (await (
      await profileGet(
        new Request("http://localhost:3000/api/profile", {
          headers: { Cookie: orgCookie },
        })
      )
    ).json()) as { user: { role: string } };
    expect(pOrg.user.role).toBe("ORGANIZER");

    // Public discovery returns 12 PUBLISHED + 1 CANCELLED = 13 events
    const pubRes = await eventsGet(
      new Request("http://localhost:3000/api/events?limit=50")
    );
    const pubData = (await pubRes.json()) as { pagination: { total: number } };
    expect(pubData.pagination.total).toBe(13);

    // Admin console sees 3 pending events oldest first
    const adminRes = await adminEventsGet(
      new Request("http://localhost:3000/api/admin/events", {
        headers: { Cookie: adminCookie },
      })
    );
    const adminData = (await adminRes.json()) as {
      pendingQueue: unknown[];
      counts: Record<string, number>;
    };
    expect(adminData.pendingQueue).toHaveLength(3);
    expect(adminData.counts.REJECTED).toBe(1);
    expect(adminData.counts.DRAFT).toBe(1);

    // Student1 sees CSE threads and hidden reply is redacted
    const cseRes = await cseThreadsGet(
      new Request("http://localhost:3000/api/hub/departments/CSE/threads", {
        headers: { Cookie: stu1Cookie },
      }),
      { params: Promise.resolve({ code: "CSE" }) }
    );
    expect(cseRes.status).toBe(200);

    const hiddenThreadRes = await threadDetailGet(
      new Request("http://localhost:3000/api/hub/threads/seed-thread-cse-2", {
        headers: { Cookie: stu1Cookie },
      }),
      { params: Promise.resolve({ threadId: "seed-thread-cse-2" }) }
    );
    const hiddenThreadText = await hiddenThreadRes.text();
    expect(hiddenThreadText).not.toContain("buy cheap exam dumps");
    expect(hiddenThreadText).toContain("Removed by moderator");
  });

  it("renders <script> payloads in event title as escaped plain text", () => {
    const html = renderToStaticMarkup(
      React.createElement(EventCard, {
        event: {
          id: "xss-test-event",
          title: "<script>alert('xss-event')</script>",
          description: "Safe plain text description",
          eventType: "HACKATHON",
          mode: "ONLINE",
          registrationFee: 0,
          prizePool: 10000,
          capacity: 50,
          registrationDeadline: new Date(Date.now() + 2 * 86400_000),
          status: "PUBLISHED",
          hostUniversity: { code: "DIU" },
          department: { code: "CSE" },
          _count: { registrations: 3 },
        },
      })
    );
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;alert(&#x27;xss-event&#x27;)&lt;/script&gt;");
  });
});
