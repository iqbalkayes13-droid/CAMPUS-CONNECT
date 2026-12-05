import { execSync } from "child_process";
import { existsSync, rmSync } from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TEST_DB_NAME = "test-events.db";

const tempStorageRel = vi.hoisted(() => {
  const rel = "./storage-test-events";
  process.env.DATABASE_URL = "file:./test-events.db";
  process.env.STORAGE_ROOT = rel;
  return rel;
});

import prisma from "@/lib/db";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME, SESSION_COOKIE_NAME } from "@/lib/security/constants";
import { hashPassword } from "@/lib/security/password";

import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as eventsGet, POST as eventsPost } from "@/app/api/events/route";
import { GET as eventByIdGet, PATCH as eventByIdPatch } from "@/app/api/events/[id]/route";
import {
  DELETE as unregisterDelete,
  POST as registerPost,
} from "@/app/api/events/[id]/register/route";
import { POST as fileUploadPost } from "@/app/api/files/route";
import { GET as fileDownloadGet } from "@/app/api/files/[id]/route";

const TEST_DB_FILE = path.resolve(process.cwd(), "prisma", TEST_DB_NAME);
const tempStorageDir = path.resolve(process.cwd(), tempStorageRel);

function cleanupArtifacts() {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const file = `${TEST_DB_FILE}${suffix}`;
    if (existsSync(file)) rmSync(file, { force: true });
  }
  if (existsSync(tempStorageDir)) {
    rmSync(tempStorageDir, { recursive: true, force: true });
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

let uniDiuId: string;
let uniDuId: string;
let uniBuetId: string;
let deptCseId: string;
let deptBbaId: string;
let deptEeeId: string;
let organizer1Id: string;
let organizer2Id: string;

const studentEmails: string[] = [];

beforeAll(async () => {
  cleanupArtifacts();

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

  const [diu, du, buet] = await Promise.all([
    prisma.university.create({ data: { code: "DIU", name: "Daffodil International University" } }),
    prisma.university.create({ data: { code: "DU", name: "University of Dhaka" } }),
    prisma.university.create({ data: { code: "BUET", name: "BUET" } }),
  ]);
  uniDiuId = diu.id;
  uniDuId = du.id;
  uniBuetId = buet.id;

  const [cse, bba, eee] = await Promise.all([
    prisma.department.create({ data: { code: "CSE", name: "Computer Science" } }),
    prisma.department.create({ data: { code: "BBA", name: "Business Administration" } }),
    prisma.department.create({ data: { code: "EEE", name: "Electrical Engineering" } }),
  ]);
  deptCseId = cse.id;
  deptBbaId = bba.id;
  deptEeeId = eee.id;

  const pwHash = await hashPassword("Phase3Pass#2026!");

  const org1 = await prisma.user.create({
    data: {
      email: "org1@campus.edu",
      passwordHash: pwHash,
      name: "Organizer One",
      role: "ORGANIZER",
      universityId: uniDiuId,
      departmentId: deptCseId,
      degreeLevel: "BACHELORS",
    },
  });
  organizer1Id = org1.id;

  const org2 = await prisma.user.create({
    data: {
      email: "org2@campus.edu",
      passwordHash: pwHash,
      name: "Organizer Two",
      role: "ORGANIZER",
      universityId: uniDuId,
      departmentId: deptBbaId,
      degreeLevel: "MASTERS",
    },
  });
  organizer2Id = org2.id;

  for (let i = 1; i <= 6; i++) {
    const email = `stu${i}@campus.edu`;
    studentEmails.push(email);
    await prisma.user.create({
      data: {
        email,
        passwordHash: pwHash,
        name: `Student ${i}`,
        role: "STUDENT",
        universityId: uniDiuId,
        departmentId: deptCseId,
        degreeLevel: "BACHELORS",
      },
    });
  }

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  // Seed diverse events across statuses, types, modes, fees, dates, prizes
  await prisma.event.createMany({
    data: [
      {
        organizerId: organizer1Id,
        hostUniversityId: uniDiuId,
        departmentId: deptCseId,
        title: "DIU AI Hackathon 2026",
        description: "Build machine learning solutions in 24 hours.",
        guidelines: "Teams of 3.",
        eligibility: "All BSc students",
        eventType: "HACKATHON",
        mode: "OFFLINE",
        venue: "DIU Innovation Hub",
        registrationFee: 500,
        prizePool: 100000,
        capacity: 100,
        registrationDeadline: new Date(now + 3 * day),
        eventStart: new Date(now + 10 * day),
        eventEnd: new Date(now + 11 * day),
        status: "PUBLISHED",
      },
      {
        organizerId: organizer1Id,
        hostUniversityId: uniDuId,
        departmentId: deptBbaId,
        title: "DU Case Competition",
        description: "National business strategy challenge.",
        guidelines: "Submit deck by round 1.",
        eligibility: "BBA and MBA students",
        eventType: "COMPETITION",
        mode: "OFFLINE",
        venue: "FBS Auditorium",
        registrationFee: 0,
        prizePool: 40000,
        capacity: 60,
        registrationDeadline: new Date(now + 12 * day),
        eventStart: new Date(now + 20 * day),
        eventEnd: new Date(now + 20 * day + 4 * 3600_000),
        status: "PUBLISHED",
      },
      {
        organizerId: organizer2Id,
        hostUniversityId: uniBuetId,
        departmentId: deptEeeId,
        title: "BUET Embedded Systems Workshop",
        description: "Hands-on microcontroller firmware seminar and lab.",
        guidelines: "Bring a laptop.",
        eligibility: "Engineering students",
        eventType: "WORKSHOP",
        mode: "ONLINE",
        onlineLink: "https://meet.example.com/buet-eee",
        registrationFee: 200,
        prizePool: 0,
        capacity: 200,
        registrationDeadline: new Date(now + 5 * day),
        eventStart: new Date(now + 6 * day),
        eventEnd: new Date(now + 6 * day + 2 * 3600_000),
        status: "PUBLISHED",
      },
      {
        organizerId: organizer2Id,
        hostUniversityId: uniDuId,
        departmentId: deptCseId,
        title: "Cancelled Cloud Seminar",
        description: "Cloud architecture walkthrough.",
        guidelines: "Open Q&A.",
        eligibility: "Everyone",
        eventType: "SEMINAR",
        mode: "ONLINE",
        onlineLink: "https://meet.example.com/cloud",
        registrationFee: 0,
        prizePool: 0,
        capacity: 50,
        registrationDeadline: new Date(now + 4 * day),
        eventStart: new Date(now + 8 * day),
        eventEnd: new Date(now + 8 * day + 3600_000),
        status: "CANCELLED",
      },
      {
        organizerId: organizer1Id,
        hostUniversityId: uniDiuId,
        departmentId: deptCseId,
        title: "Secret Draft Event",
        description: "Should never appear in public list.",
        guidelines: "Draft only.",
        eligibility: "None",
        eventType: "SEMINAR",
        mode: "OFFLINE",
        venue: "Room 101",
        registrationFee: 0,
        prizePool: 0,
        registrationDeadline: new Date(now + 3 * day),
        eventStart: new Date(now + 10 * day),
        eventEnd: new Date(now + 11 * day),
        status: "DRAFT",
      },
      {
        organizerId: organizer1Id,
        hostUniversityId: uniDiuId,
        departmentId: deptCseId,
        title: "Secret Pending Event",
        description: "Pending approval, hidden publicly.",
        guidelines: "Pending.",
        eligibility: "None",
        eventType: "WORKSHOP",
        mode: "OFFLINE",
        venue: "Room 102",
        registrationFee: 0,
        prizePool: 0,
        registrationDeadline: new Date(now + 3 * day),
        eventStart: new Date(now + 10 * day),
        eventEnd: new Date(now + 11 * day),
        status: "PENDING_APPROVAL",
      },
    ],
  });
});

afterAll(async () => {
  await prisma.$disconnect();
  cleanupArtifacts();
});

describe("Phase 3: Event Discovery, Registration Concurrency & Uploads", () => {
  it("excludes DRAFT/PENDING events from public list and supports all filters, sorts, and max-50 pagination", async () => {
    // Base public list only returns 4 public events (3 PUBLISHED + 1 CANCELLED)
    const baseRes = await eventsGet(new Request("http://localhost:3000/api/events?limit=200"));
    expect(baseRes.status).toBe(200);
    const baseData = (await baseRes.json()) as {
      items: Array<{ title: string; status: string }>;
      pagination: { total: number; limit: number };
    };
    expect(baseData.pagination.limit).toBe(50); // Max 50 enforced
    expect(baseData.pagination.total).toBe(4);
    expect(baseData.items.some((e) => e.title.includes("Secret"))).toBe(false);

    // Keyword filter
    const kwRes = await eventsGet(new Request("http://localhost:3000/api/events?q=machine%20learning"));
    const kwData = (await kwRes.json()) as { items: Array<{ title: string }> };
    expect(kwData.items.map((e) => e.title)).toEqual(["DIU AI Hackathon 2026"]);

    // University + Department filter
    const uniDeptRes = await eventsGet(
      new Request("http://localhost:3000/api/events?university=DU&department=BBA")
    );
    const uniDeptData = (await uniDeptRes.json()) as { items: Array<{ title: string }> };
    expect(uniDeptData.items.map((e) => e.title)).toEqual(["DU Case Competition"]);

    // Event type + mode + fee filters
    const onlinePaidRes = await eventsGet(
      new Request("http://localhost:3000/api/events?eventType=WORKSHOP&mode=ONLINE&fee=paid")
    );
    const onlinePaidData = (await onlinePaidRes.json()) as { items: Array<{ title: string }> };
    expect(onlinePaidData.items.map((e) => e.title)).toEqual(["BUET Embedded Systems Workshop"]);

    // Free filter
    const freeRes = await eventsGet(new Request("http://localhost:3000/api/events?fee=free"));
    const freeData = (await freeRes.json()) as { items: Array<{ title: string }> };
    expect(freeData.items).toHaveLength(2);

    // Deadline within 7 days filter (DIU +3d, BUET +5d, Cancelled +4d; excludes DU +12d)
    const soonRes = await eventsGet(
      new Request("http://localhost:3000/api/events?deadlineSoon=true")
    );
    const soonData = (await soonRes.json()) as { items: Array<{ title: string }> };
    expect(soonData.items.some((e) => e.title === "DU Case Competition")).toBe(false);
    expect(soonData.items).toHaveLength(3);

    // Min prize + sort=prize
    const prizeRes = await eventsGet(
      new Request("http://localhost:3000/api/events?minPrize=30000&sort=prize")
    );
    const prizeData = (await prizeRes.json()) as { items: Array<{ title: string }> };
    expect(prizeData.items.map((e) => e.title)).toEqual([
      "DIU AI Hackathon 2026",
      "DU Case Competition",
    ]);

    // Date range filter
    const futureTarget = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const dateRes = await eventsGet(
      new Request(
        `http://localhost:3000/api/events?dateFrom=${futureTarget}&dateTo=${futureTarget}`
      )
    );
    const dateData = (await dateRes.json()) as { items: Array<{ title: string }> };
    expect(dateData.items.map((e) => e.title)).toEqual(["DU Case Competition"]);
  });

  it("enforces organizer create/edit validation, IDOR protection, and reverts PUBLISHED edit to PENDING_APPROVAL", async () => {
    const stuAuth = await loginAs(studentEmails[0], "Phase3Pass#2026!", "10.1.0.1");
    const org1Auth = await loginAs("org1@campus.edu", "Phase3Pass#2026!", "10.1.0.2");
    const org2Auth = await loginAs("org2@campus.edu", "Phase3Pass#2026!", "10.1.0.3");

    const now = Date.now();
    const validPayload = {
      title: "DIU Programming Contest",
      description: "Algorithmic coding contest for undergrads.",
      guidelines: "ICPC rules apply.",
      eligibility: "All BSc students",
      eventType: "COMPETITION",
      mode: "OFFLINE",
      venue: "DIU Main Auditorium",
      onlineLink: null,
      departmentId: deptCseId,
      hostUniversityId: uniDiuId,
      registrationFee: 300,
      prizePool: 25000,
      capacity: 50,
      registrationUrl: "https://diu.example.com/register",
      rulebookUrl: "https://diu.example.com/rules.pdf",
      rulebookFileId: null,
      registrationDeadline: new Date(now + 4 * 86400_000).toISOString(),
      eventStart: new Date(now + 8 * 86400_000).toISOString(),
      eventEnd: new Date(now + 9 * 86400_000).toISOString(),
    };

    // Student cannot create event -> 403
    const stuCreate = await eventsPost(
      new Request("http://localhost:3000/api/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: stuAuth.cookieStr,
          [CSRF_HEADER_NAME]: stuAuth.csrf,
        },
        body: JSON.stringify(validPayload),
      })
    );
    expect(stuCreate.status).toBe(403);

    // Bad inputs rejected: OFFLINE without venue, javascript: URL, negative fee, bad dates
    for (const badPatch of [
      { venue: "" },
      { mode: "ONLINE", venue: null, onlineLink: null },
      { registrationUrl: "javascript:alert(1)" },
      { registrationFee: -50 },
      {
        registrationDeadline: new Date(now + 10 * 86400_000).toISOString(),
        eventStart: new Date(now + 5 * 86400_000).toISOString(),
      },
    ]) {
      const badRes = await eventsPost(
        new Request("http://localhost:3000/api/events", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: org1Auth.cookieStr,
            [CSRF_HEADER_NAME]: org1Auth.csrf,
          },
          body: JSON.stringify({ ...validPayload, ...badPatch }),
        })
      );
      expect(badRes.status).toBe(400);
    }

    // Organizer 1 creates DRAFT event
    const createRes = await eventsPost(
      new Request("http://localhost:3000/api/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1Auth.cookieStr,
          [CSRF_HEADER_NAME]: org1Auth.csrf,
        },
        body: JSON.stringify(validPayload),
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      event: { id: string; status: string };
    };
    expect(createdBody.event.status).toBe("DRAFT");

    // Draft event is invisible to public GET /api/events/[id]
    const publicDraftGet = await eventByIdGet(
      new Request(`http://localhost:3000/api/events/${createdBody.event.id}`),
      { params: Promise.resolve({ id: createdBody.event.id }) }
    );
    expect(publicDraftGet.status).toBe(401);

    // Organizer 2 cannot edit Organizer 1's event (IDOR) -> 403
    const idorEdit = await eventByIdPatch(
      new Request(`http://localhost:3000/api/events/${createdBody.event.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: org2Auth.cookieStr,
          [CSRF_HEADER_NAME]: org2Auth.csrf,
        },
        body: JSON.stringify({ ...validPayload, title: "Hijacked Title" }),
      }),
      { params: Promise.resolve({ id: createdBody.event.id }) }
    );
    expect(idorEdit.status).toBe(403);

    // Organizer 1 edits own DRAFT event -> 200
    const ownEdit = await eventByIdPatch(
      new Request(`http://localhost:3000/api/events/${createdBody.event.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1Auth.cookieStr,
          [CSRF_HEADER_NAME]: org1Auth.csrf,
        },
        body: JSON.stringify({ ...validPayload, title: "DIU Programming Contest v2" }),
      }),
      { params: Promise.resolve({ id: createdBody.event.id }) }
    );
    expect(ownEdit.status).toBe(200);

    // Editing a PUBLISHED event's fee reverts it to PENDING_APPROVAL
    const publishedEvent = await prisma.event.findFirstOrThrow({
      where: { organizerId: organizer1Id, status: "PUBLISHED" },
    });
    const pubEdit = await eventByIdPatch(
      new Request(`http://localhost:3000/api/events/${publishedEvent.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: org1Auth.cookieStr,
          [CSRF_HEADER_NAME]: org1Auth.csrf,
        },
        body: JSON.stringify({
          title: publishedEvent.title,
          description: publishedEvent.description,
          guidelines: publishedEvent.guidelines,
          eligibility: publishedEvent.eligibility,
          eventType: publishedEvent.eventType,
          mode: publishedEvent.mode,
          venue: publishedEvent.venue,
          onlineLink: publishedEvent.onlineLink,
          departmentId: publishedEvent.departmentId,
          hostUniversityId: publishedEvent.hostUniversityId,
          registrationFee: publishedEvent.registrationFee + 100,
          prizePool: publishedEvent.prizePool,
          capacity: publishedEvent.capacity,
          registrationUrl: publishedEvent.registrationUrl,
          rulebookUrl: publishedEvent.rulebookUrl,
          rulebookFileId: publishedEvent.rulebookFileId,
          registrationDeadline: publishedEvent.registrationDeadline.toISOString(),
          eventStart: publishedEvent.eventStart.toISOString(),
          eventEnd: publishedEvent.eventEnd.toISOString(),
        }),
      }),
      { params: Promise.resolve({ id: publishedEvent.id }) }
    );
    expect(pubEdit.status).toBe(200);
    const pubEditBody = (await pubEdit.json()) as { event: { status: string } };
    expect(pubEditBody.event.status).toBe("PENDING_APPROVAL");
  });

  it("prevents capacity overflow under concurrent registrations and blocks duplicate/cancelled registrations", async () => {
    const now = Date.now();
    const limitedEvent = await prisma.event.create({
      data: {
        organizerId: organizer1Id,
        hostUniversityId: uniDiuId,
        departmentId: deptCseId,
        title: "Limited Capacity Lab",
        description: "Only 2 seats.",
        guidelines: "First come first served.",
        eligibility: "Students",
        eventType: "WORKSHOP",
        mode: "OFFLINE",
        venue: "Lab 404",
        registrationFee: 0,
        prizePool: 0,
        capacity: 2,
        registrationDeadline: new Date(now + 2 * 86400_000),
        eventStart: new Date(now + 5 * 86400_000),
        eventEnd: new Date(now + 5 * 86400_000 + 3600_000),
        status: "PUBLISHED",
      },
    });

    const auths = await Promise.all(
      studentEmails.map((email, idx) =>
        loginAs(email, "Phase3Pass#2026!", `10.2.0.${idx + 1}`)
      )
    );

    // 6 concurrent registration requests for capacity=2
    const results = await Promise.all(
      auths.map((auth) =>
        registerPost(
          new Request(
            `http://localhost:3000/api/events/${limitedEvent.id}/register`,
            {
              method: "POST",
              headers: {
                Cookie: auth.cookieStr,
                [CSRF_HEADER_NAME]: auth.csrf,
              },
            }
          ),
          { params: Promise.resolve({ id: limitedEvent.id }) }
        )
      )
    );

    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(2);
    expect(statuses.filter((s) => s === 409)).toHaveLength(4);

    const countInDb = await prisma.registration.count({
      where: { eventId: limitedEvent.id },
    });
    expect(countInDb).toBe(2);

    // Unregister one student, verify duplicate fails for the remaining registered student
    const registeredIdx = statuses.findIndex((s) => s === 201);
    const otherRegisteredIdx = statuses.findIndex(
      (s, idx) => s === 201 && idx !== registeredIdx
    );

    const dupRes = await registerPost(
      new Request(
        `http://localhost:3000/api/events/${limitedEvent.id}/register`,
        {
          method: "POST",
          headers: {
            Cookie: auths[otherRegisteredIdx].cookieStr,
            [CSRF_HEADER_NAME]: auths[otherRegisteredIdx].csrf,
          },
        }
      ),
      { params: Promise.resolve({ id: limitedEvent.id }) }
    );
    expect(dupRes.status).toBe(409);

    const unregRes = await unregisterDelete(
      new Request(
        `http://localhost:3000/api/events/${limitedEvent.id}/register`,
        {
          method: "DELETE",
          headers: {
            Cookie: auths[registeredIdx].cookieStr,
            [CSRF_HEADER_NAME]: auths[registeredIdx].csrf,
          },
        }
      ),
      { params: Promise.resolve({ id: limitedEvent.id }) }
    );
    expect(unregRes.status).toBe(200);

    // Registration on CANCELLED event is rejected
    const cancelled = await prisma.event.findFirstOrThrow({
      where: { status: "CANCELLED" },
    });
    const cancelledReg = await registerPost(
      new Request(
        `http://localhost:3000/api/events/${cancelled.id}/register`,
        {
          method: "POST",
          headers: {
            Cookie: auths[0].cookieStr,
            [CSRF_HEADER_NAME]: auths[0].csrf,
          },
        }
      ),
      { params: Promise.resolve({ id: cancelled.id }) }
    );
    expect(cancelledReg.status).toBe(400);
  });

  it("validates PDF magic bytes & max 5 MB size, invokes StubScanner, and gates downloads via /api/files/[id]", async () => {
    const stuAuth = await loginAs(studentEmails[0], "Phase3Pass#2026!", "10.3.0.1");
    const orgAuth = await loginAs("org1@campus.edu", "Phase3Pass#2026!", "10.3.0.2");

    // Student cannot upload -> 403
    const stuForm = new FormData();
    stuForm.append(
      "file",
      new File([Buffer.from("%PDF-1.4\nhello")], "rules.pdf", {
        type: "application/pdf",
      })
    );
    const stuUpload = await fileUploadPost(
      new Request("http://localhost:3000/api/files", {
        method: "POST",
        headers: {
          Cookie: stuAuth.cookieStr,
          [CSRF_HEADER_NAME]: stuAuth.csrf,
        },
        body: stuForm,
      })
    );
    expect(stuUpload.status).toBe(403);

    // Fake PDF (wrong magic bytes) -> 400
    const fakeForm = new FormData();
    fakeForm.append(
      "file",
      new File([Buffer.from("<html><script>alert(1)</script></html>")], "fake.pdf", {
        type: "application/pdf",
      })
    );
    const fakeUpload = await fileUploadPost(
      new Request("http://localhost:3000/api/files", {
        method: "POST",
        headers: {
          Cookie: orgAuth.cookieStr,
          [CSRF_HEADER_NAME]: orgAuth.csrf,
        },
        body: fakeForm,
      })
    );
    expect(fakeUpload.status).toBe(400);

    // Oversized PDF (> 5 MB) -> 400
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 10, 0x20);
    Buffer.from("%PDF-1.4\n").copy(oversized, 0);
    const bigForm = new FormData();
    bigForm.append(
      "file",
      new File([oversized], "huge.pdf", { type: "application/pdf" })
    );
    const bigUpload = await fileUploadPost(
      new Request("http://localhost:3000/api/files", {
        method: "POST",
        headers: {
          Cookie: orgAuth.cookieStr,
          [CSRF_HEADER_NAME]: orgAuth.csrf,
        },
        body: bigForm,
      })
    );
    expect(bigUpload.status).toBe(400);

    // Valid PDF upload -> 201 and logs StubScanner message
    const logSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const validPdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");
    const validForm = new FormData();
    validForm.append(
      "file",
      new File([validPdfBytes], "official-rulebook.pdf", {
        type: "application/pdf",
      })
    );
    const validUpload = await fileUploadPost(
      new Request("http://localhost:3000/api/files", {
        method: "POST",
        headers: {
          Cookie: orgAuth.cookieStr,
          [CSRF_HEADER_NAME]: orgAuth.csrf,
        },
        body: validForm,
      })
    );
    expect(validUpload.status).toBe(201);
    expect(logSpy).toHaveBeenCalledWith("STUB: no real malware scan");
    logSpy.mockRestore();

    const uploadBody = (await validUpload.json()) as {
      file: { id: string; originalName: string; sizeBytes: number };
    };
    expect(uploadBody.file.originalName).toBe("official-rulebook.pdf");

    // Unattached file is private: unauthenticated -> 401, student -> 403, owner -> 200
    const unauthDownload = await fileDownloadGet(
      new Request(`http://localhost:3000/api/files/${uploadBody.file.id}`),
      { params: Promise.resolve({ id: uploadBody.file.id }) }
    );
    expect(unauthDownload.status).toBe(401);

    const stuDownload = await fileDownloadGet(
      new Request(`http://localhost:3000/api/files/${uploadBody.file.id}`, {
        headers: { Cookie: stuAuth.cookieStr },
      }),
      { params: Promise.resolve({ id: uploadBody.file.id }) }
    );
    expect(stuDownload.status).toBe(403);

    const ownerDownload = await fileDownloadGet(
      new Request(`http://localhost:3000/api/files/${uploadBody.file.id}`, {
        headers: { Cookie: orgAuth.cookieStr },
      }),
      { params: Promise.resolve({ id: uploadBody.file.id }) }
    );
    expect(ownerDownload.status).toBe(200);
    expect(ownerDownload.headers.get("Content-Type")).toBe("application/pdf");
    expect(ownerDownload.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const downloadedBuf = Buffer.from(await ownerDownload.arrayBuffer());
    expect(downloadedBuf.equals(validPdfBytes)).toBe(true);

    // Attach to a PUBLISHED event -> public download allowed (200)
    const now = Date.now();
    await prisma.event.create({
      data: {
        organizerId: organizer1Id,
        hostUniversityId: uniDiuId,
        departmentId: deptCseId,
        title: "Published With Rulebook PDF",
        description: "Has attached PDF rulebook.",
        guidelines: "Read PDF.",
        eligibility: "All",
        eventType: "SEMINAR",
        mode: "OFFLINE",
        venue: "Main Hall",
        rulebookFileId: uploadBody.file.id,
        registrationDeadline: new Date(now + 2 * 86400_000),
        eventStart: new Date(now + 4 * 86400_000),
        eventEnd: new Date(now + 4 * 86400_000 + 3600_000),
        status: "PUBLISHED",
      },
    });

    const publicDownload = await fileDownloadGet(
      new Request(`http://localhost:3000/api/files/${uploadBody.file.id}`),
      { params: Promise.resolve({ id: uploadBody.file.id }) }
    );
    expect(publicDownload.status).toBe(200);
    expect(SESSION_COOKIE_NAME).toBe("cc_session");
  });
});
