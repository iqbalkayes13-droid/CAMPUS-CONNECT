import { execSync } from "child_process";
import { existsSync, rmSync } from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TEST_DB_NAME = "test-workflow.db";

vi.hoisted(() => {
  process.env.DATABASE_URL = `file:./${"test-workflow.db"}`;
});

import prisma from "@/lib/db";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/lib/security/constants";
import { hashPassword } from "@/lib/security/password";

import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { GET as eventsGet, POST as eventsPost } from "@/app/api/events/route";
import {
  DELETE as eventDelete,
  GET as eventByIdGet,
  PATCH as eventPatch,
} from "@/app/api/events/[id]/route";
import { POST as transitionPost } from "@/app/api/events/[id]/transition/route";
import { GET as adminEventsGet } from "@/app/api/admin/events/route";
import { GET as adminUsersGet } from "@/app/api/admin/users/route";
import { PATCH as adminStatusPatch } from "@/app/api/admin/users/[id]/status/route";
import { GET as adminAuditGet } from "@/app/api/admin/audit-logs/route";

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

let uniId: string;
let deptId: string;
let adminId: string;
let studentId: string;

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

  const uni = await prisma.university.create({
    data: { code: "DIU", name: "Daffodil International University" },
  });
  uniId = uni.id;

  const dept = await prisma.department.create({
    data: { code: "CSE", name: "Computer Science" },
  });
  deptId = dept.id;

  const pwHash = await hashPassword("Phase4Pass#2026!");

  const admin = await prisma.user.create({
    data: {
      email: "admin@wf.edu",
      passwordHash: pwHash,
      name: "Admin WF",
      role: "ADMIN",
      universityId: uniId,
      departmentId: deptId,
      degreeLevel: "MASTERS",
    },
  });
  adminId = admin.id;

  await prisma.user.create({
    data: {
      email: "org1@wf.edu",
      passwordHash: pwHash,
      name: "Organizer One",
      role: "ORGANIZER",
      universityId: uniId,
      departmentId: deptId,
      degreeLevel: "BACHELORS",
    },
  });

  await prisma.user.create({
    data: {
      email: "org2@wf.edu",
      passwordHash: pwHash,
      name: "Organizer Two",
      role: "ORGANIZER",
      universityId: uniId,
      departmentId: deptId,
      degreeLevel: "BACHELORS",
    },
  });

  const stu = await prisma.user.create({
    data: {
      email: "stu@wf.edu",
      passwordHash: pwHash,
      name: "Student WF",
      role: "STUDENT",
      universityId: uniId,
      departmentId: deptId,
      degreeLevel: "BACHELORS",
    },
  });
  studentId = stu.id;
});

afterAll(async () => {
  await prisma.$disconnect();
  cleanupTestDb();
});

function buildEventPayload(title: string) {
  const now = Date.now();
  return {
    title,
    description: "Detailed workflow test event description.",
    guidelines: "Follow guidelines.",
    eligibility: "All university students",
    eventType: "HACKATHON",
    mode: "OFFLINE",
    venue: "Main Auditorium",
    onlineLink: null,
    departmentId: deptId,
    hostUniversityId: uniId,
    registrationFee: 0,
    prizePool: 15000,
    capacity: 100,
    registrationUrl: null,
    rulebookUrl: "https://example.com/rulebook.pdf",
    rulebookFileId: null,
    registrationDeadline: new Date(now + 3 * 86400_000).toISOString(),
    eventStart: new Date(now + 6 * 86400_000).toISOString(),
    eventEnd: new Date(now + 7 * 86400_000).toISOString(),
  };
}

describe("Phase 4: Workflow State Machine, IDOR, and Admin Console", () => {
  it("enforces full moderation workflow, locks PENDING from edits/public, and writes audit logs", async () => {
    const org1 = await loginAs("org1@wf.edu", "Phase4Pass#2026!", "10.4.0.1");
    const org2 = await loginAs("org2@wf.edu", "Phase4Pass#2026!", "10.4.0.2");
    const stu = await loginAs("stu@wf.edu", "Phase4Pass#2026!", "10.4.0.3");
    const admin = await loginAs("admin@wf.edu", "Phase4Pass#2026!", "10.4.0.4");

    // 1. Organizer creates event -> DRAFT
    const createRes = await eventsPost(
      new Request("http://localhost:3000/api/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1.cookieStr,
          [CSRF_HEADER_NAME]: org1.csrf,
        },
        body: JSON.stringify(buildEventPayload("Workflow Hackathon")),
      })
    );
    expect(createRes.status).toBe(201);
    const { event } = (await createRes.json()) as {
      event: { id: string; status: string };
    };
    expect(event.status).toBe("DRAFT");

    // Invalid transitions from DRAFT:
    // - Admin cannot approve a DRAFT directly -> 400
    const approveDraft = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({ action: "APPROVE" }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(approveDraft.status).toBe(400);

    // - Organizer cannot cancel a DRAFT -> 400
    const cancelDraft = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1.cookieStr,
          [CSRF_HEADER_NAME]: org1.csrf,
        },
        body: JSON.stringify({ action: "CANCEL" }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(cancelDraft.status).toBe(400);

    // - IDOR: Organizer 2 cannot submit Organizer 1's DRAFT -> 403
    const idorSubmit = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: org2.cookieStr,
          [CSRF_HEADER_NAME]: org2.csrf,
        },
        body: JSON.stringify({ action: "SUBMIT" }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(idorSubmit.status).toBe(403);

    // 2. Organizer 1 submits -> PENDING_APPROVAL
    const submitRes = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1.cookieStr,
          [CSRF_HEADER_NAME]: org1.csrf,
        },
        body: JSON.stringify({ action: "SUBMIT" }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(submitRes.status).toBe(200);
    expect(((await submitRes.json()) as { event: { status: string } }).event.status).toBe(
      "PENDING_APPROVAL"
    );

    // Locked from editing while PENDING_APPROVAL -> 403
    const editPending = await eventPatch(
      new Request(`http://localhost:3000/api/events/${event.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1.cookieStr,
          [CSRF_HEADER_NAME]: org1.csrf,
        },
        body: JSON.stringify(buildEventPayload("Attempted Edit While Pending")),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(editPending.status).toBe(403);

    // Invisible in public list and public detail
    const publicList = await eventsGet(new Request("http://localhost:3000/api/events"));
    const listBody = (await publicList.json()) as { items: Array<{ id: string }> };
    expect(listBody.items.some((i) => i.id === event.id)).toBe(false);

    const stuDetail = await eventByIdGet(
      new Request(`http://localhost:3000/api/events/${event.id}`, {
        headers: { Cookie: stu.cookieStr },
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(stuDetail.status).toBe(403);

    // Organizer cannot self-approve -> 403
    const selfApprove = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1.cookieStr,
          [CSRF_HEADER_NAME]: org1.csrf,
        },
        body: JSON.stringify({ action: "APPROVE" }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(selfApprove.status).toBe(403);

    // 3. Admin reject without reason -> 400
    const rejectNoReason = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({ action: "REJECT", reason: "   " }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(rejectNoReason.status).toBe(400);

    // Admin reject with reason -> REJECTED
    const rejectOk = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({
          action: "REJECT",
          reason: "Please add detailed schedule in guidelines.",
        }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(rejectOk.status).toBe(200);
    const rejBody = (await rejectOk.json()) as {
      event: { status: string; rejectionReason: string };
    };
    expect(rejBody.event.status).toBe("REJECTED");
    expect(rejBody.event.rejectionReason).toBe(
      "Please add detailed schedule in guidelines."
    );

    // Organizer sees rejection reason, edits, and resubmits -> PENDING_APPROVAL
    const orgViewRejected = await eventByIdGet(
      new Request(`http://localhost:3000/api/events/${event.id}`, {
        headers: { Cookie: org1.cookieStr },
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(orgViewRejected.status).toBe(200);
    const viewed = (await orgViewRejected.json()) as {
      event: { rejectionReason: string };
    };
    expect(viewed.event.rejectionReason).toBe(
      "Please add detailed schedule in guidelines."
    );

    const editRejected = await eventPatch(
      new Request(`http://localhost:3000/api/events/${event.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1.cookieStr,
          [CSRF_HEADER_NAME]: org1.csrf,
        },
        body: JSON.stringify(buildEventPayload("Workflow Hackathon Revised")),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(editRejected.status).toBe(200);

    const resubmitRes = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1.cookieStr,
          [CSRF_HEADER_NAME]: org1.csrf,
        },
        body: JSON.stringify({ action: "SUBMIT" }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(resubmitRes.status).toBe(200);

    // 4. Admin approves -> PUBLISHED, now visible publicly
    const approveOk = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({ action: "APPROVE" }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(approveOk.status).toBe(200);

    const publicAfterApprove = await eventsGet(
      new Request("http://localhost:3000/api/events")
    );
    const pubBody = (await publicAfterApprove.json()) as {
      items: Array<{ id: string; status: string }>;
    };
    expect(pubBody.items.find((i) => i.id === event.id)?.status).toBe("PUBLISHED");

    // 5. IDOR: Organizer 2 cannot cancel Organizer 1's PUBLISHED event -> 403
    const idorCancel = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: org2.cookieStr,
          [CSRF_HEADER_NAME]: org2.csrf,
        },
        body: JSON.stringify({ action: "CANCEL" }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(idorCancel.status).toBe(403);

    // Organizer 1 cancels own PUBLISHED event -> CANCELLED
    const ownCancel = await transitionPost(
      new Request(`http://localhost:3000/api/events/${event.id}/transition`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1.cookieStr,
          [CSRF_HEADER_NAME]: org1.csrf,
        },
        body: JSON.stringify({ action: "CANCEL" }),
      }),
      { params: Promise.resolve({ id: event.id }) }
    );
    expect(ownCancel.status).toBe(200);
    expect(((await ownCancel.json()) as { event: { status: string } }).event.status).toBe(
      "CANCELLED"
    );

    // Audit trail contains every transition
    const auditRows = await prisma.auditLog.findMany({
      where: { entityType: "EVENT", entityId: event.id },
      orderBy: { createdAt: "asc" },
    });
    expect(auditRows.map((a) => a.action)).toEqual([
      "EVENT_CREATED",
      "EVENT_SUBMITTED",
      "EVENT_REJECTED",
      "EVENT_UPDATED",
      "EVENT_SUBMITTED",
      "EVENT_APPROVED",
      "EVENT_CANCELLED",
    ]);
  });

  it("supports admin manual event injection, oldest-first queue, user suspend/unsuspend, event deletion, and RBAC guards", async () => {
    const org1 = await loginAs("org1@wf.edu", "Phase4Pass#2026!", "10.4.1.1");
    const stu = await loginAs("stu@wf.edu", "Phase4Pass#2026!", "10.4.1.2");
    const admin = await loginAs("admin@wf.edu", "Phase4Pass#2026!", "10.4.1.3");

    // Non-admins blocked from admin endpoints -> 403 / 401
    expect(
      (await adminEventsGet(new Request("http://localhost:3000/api/admin/events"))).status
    ).toBe(401);
    expect(
      (
        await adminEventsGet(
          new Request("http://localhost:3000/api/admin/events", {
            headers: { Cookie: stu.cookieStr },
          })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await adminUsersGet(
          new Request("http://localhost:3000/api/admin/users", {
            headers: { Cookie: org1.cookieStr },
          })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await adminAuditGet(
          new Request("http://localhost:3000/api/admin/audit-logs", {
            headers: { Cookie: stu.cookieStr },
          })
        )
      ).status
    ).toBe(403);

    // Admin manual event injection goes straight to PUBLISHED
    const adminCreate = await eventsPost(
      new Request("http://localhost:3000/api/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify(buildEventPayload("Admin Direct Published Event")),
      })
    );
    expect(adminCreate.status).toBe(201);
    const adminCreatedEvent = (
      (await adminCreate.json()) as { event: { id: string; status: string } }
    ).event;
    expect(adminCreatedEvent.status).toBe("PUBLISHED");

    // Create 2 pending events and verify admin queue orders oldest first
    const p1 = await prisma.event.create({
      data: {
        ...buildEventPayload("Older Pending"),
        organizerId: adminId,
        registrationDeadline: new Date(Date.now() + 86400_000),
        eventStart: new Date(Date.now() + 2 * 86400_000),
        eventEnd: new Date(Date.now() + 3 * 86400_000),
        status: "PENDING_APPROVAL",
        submittedAt: new Date(Date.now() - 60_000),
      },
    });
    const p2 = await prisma.event.create({
      data: {
        ...buildEventPayload("Newer Pending"),
        organizerId: adminId,
        registrationDeadline: new Date(Date.now() + 86400_000),
        eventStart: new Date(Date.now() + 2 * 86400_000),
        eventEnd: new Date(Date.now() + 3 * 86400_000),
        status: "PENDING_APPROVAL",
        submittedAt: new Date(Date.now() - 10_000),
      },
    });

    const queueRes = await adminEventsGet(
      new Request("http://localhost:3000/api/admin/events", {
        headers: { Cookie: admin.cookieStr },
      })
    );
    expect(queueRes.status).toBe(200);
    const queueBody = (await queueRes.json()) as {
      counts: Record<string, number>;
      pendingQueue: Array<{ id: string }>;
    };
    expect(queueBody.counts.PENDING_APPROVAL).toBeGreaterThanOrEqual(2);
    const idx1 = queueBody.pendingQueue.findIndex((x) => x.id === p1.id);
    const idx2 = queueBody.pendingQueue.findIndex((x) => x.id === p2.id);
    expect(idx1).toBeLessThan(idx2);

    // Admin cannot suspend self -> 403
    const selfSuspend = await adminStatusPatch(
      new Request(`http://localhost:3000/api/admin/users/${adminId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({ status: "SUSPENDED" }),
      }),
      { params: Promise.resolve({ id: adminId }) }
    );
    expect(selfSuspend.status).toBe(403);

    // Admin suspends student -> invalidates student session (401)
    const suspendStu = await adminStatusPatch(
      new Request(`http://localhost:3000/api/admin/users/${studentId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({ status: "SUSPENDED" }),
      }),
      { params: Promise.resolve({ id: studentId }) }
    );
    expect(suspendStu.status).toBe(200);

    const stuMeAfterSuspend = await meGet(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { Cookie: stu.cookieStr },
      })
    );
    expect(stuMeAfterSuspend.status).toBe(401);

    // Unsuspend student -> can log in again
    const unsuspendStu = await adminStatusPatch(
      new Request(`http://localhost:3000/api/admin/users/${studentId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
        body: JSON.stringify({ status: "ACTIVE" }),
      }),
      { params: Promise.resolve({ id: studentId }) }
    );
    expect(unsuspendStu.status).toBe(200);

    // Organizer cannot delete event -> 403; Admin deletes event -> 200 + audit log
    const orgDelete = await eventDelete(
      new Request(`http://localhost:3000/api/events/${adminCreatedEvent.id}`, {
        method: "DELETE",
        headers: {
          Cookie: org1.cookieStr,
          [CSRF_HEADER_NAME]: org1.csrf,
        },
      }),
      { params: Promise.resolve({ id: adminCreatedEvent.id }) }
    );
    expect(orgDelete.status).toBe(403);

    const adminDelete = await eventDelete(
      new Request(`http://localhost:3000/api/events/${adminCreatedEvent.id}`, {
        method: "DELETE",
        headers: {
          Cookie: admin.cookieStr,
          [CSRF_HEADER_NAME]: admin.csrf,
        },
      }),
      { params: Promise.resolve({ id: adminCreatedEvent.id }) }
    );
    expect(adminDelete.status).toBe(200);

    const auditRes = await adminAuditGet(
      new Request("http://localhost:3000/api/admin/audit-logs", {
        headers: { Cookie: admin.cookieStr },
      })
    );
    expect(auditRes.status).toBe(200);
    const auditBody = (await auditRes.json()) as {
      logs: Array<{ action: string }>;
    };
    expect(auditBody.logs.some((l) => l.action === "EVENT_DELETED")).toBe(true);
    expect(auditBody.logs.some((l) => l.action === "USER_STATUS_CHANGED")).toBe(true);
  });
});
