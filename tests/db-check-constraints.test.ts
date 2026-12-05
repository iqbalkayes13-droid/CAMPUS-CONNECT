import { execSync } from "child_process";
import { existsSync, rmSync } from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

const TEST_DB_FILE = path.resolve(process.cwd(), "prisma", "test-check.db");
const TEST_DB_URL = "file:./test-check.db";

let prisma: PrismaClient;
let uniId: string;
let deptId: string;
let userId: string;

function cleanupTestDb() {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const file = `${TEST_DB_FILE}${suffix}`;
    if (existsSync(file)) {
      rmSync(file, { force: true });
    }
  }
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
    env: {
      ...process.env,
      DATABASE_URL: TEST_DB_URL,
    },
    stdio: "pipe",
  });

  prisma = new PrismaClient({
    datasources: {
      db: { url: TEST_DB_URL },
    },
  });

  const uni = await prisma.university.create({
    data: { code: "TESTU", name: "Test University" },
  });
  uniId = uni.id;

  const dept = await prisma.department.create({
    data: { code: "TESTCSE", name: "Test Computer Science" },
  });
  deptId = dept.id;

  const user = await prisma.user.create({
    data: {
      email: "organizer@test.edu",
      passwordHash: "hashed-password-placeholder",
      name: "Test Organizer",
      role: "ORGANIZER",
      universityId: uniId,
      degreeLevel: "BACHELORS",
      departmentId: deptId,
      status: "ACTIVE",
    },
  });
  userId = user.id;
});

afterAll(async () => {
  if (prisma) {
    await prisma.$disconnect();
  }
  cleanupTestDb();
});

async function expectCheckFailure(fn: () => Promise<unknown>) {
  await expect(fn()).rejects.toThrow(/CHECK constraint failed/i);
}

describe("Database CHECK constraints", () => {
  describe("users table", () => {
    it("rejects invalid role", async () => {
      await expectCheckFailure(() =>
        prisma.user.create({
          data: {
            email: "badrole@test.edu",
            passwordHash: "hash",
            name: "Bad Role",
            role: "SUPERUSER",
            universityId: uniId,
            degreeLevel: "BACHELORS",
            departmentId: deptId,
          },
        })
      );
    });

    it("rejects invalid degreeLevel", async () => {
      await expectCheckFailure(() =>
        prisma.user.create({
          data: {
            email: "baddegree@test.edu",
            passwordHash: "hash",
            name: "Bad Degree",
            role: "STUDENT",
            universityId: uniId,
            degreeLevel: "PHD",
            departmentId: deptId,
          },
        })
      );
    });

    it("rejects invalid status", async () => {
      await expectCheckFailure(() =>
        prisma.user.create({
          data: {
            email: "badstatus@test.edu",
            passwordHash: "hash",
            name: "Bad Status",
            role: "STUDENT",
            universityId: uniId,
            degreeLevel: "MASTERS",
            departmentId: deptId,
            status: "BANNED",
          },
        })
      );
    });

    it("rejects non-lowercase email", async () => {
      await expectCheckFailure(() =>
        prisma.user.create({
          data: {
            email: "Upper@Test.edu",
            passwordHash: "hash",
            name: "Uppercase Email",
            role: "STUDENT",
            universityId: uniId,
            degreeLevel: "BACHELORS",
            departmentId: deptId,
          },
        })
      );
    });
  });

  describe("events table", () => {
    const baseDates = {
      registrationDeadline: new Date("2026-12-10T10:00:00.000Z"),
      eventStart: new Date("2026-12-15T10:00:00.000Z"),
      eventEnd: new Date("2026-12-15T18:00:00.000Z"),
    };

    const validOfflineEvent = () => ({
      organizerId: userId,
      departmentId: deptId,
      hostUniversityId: uniId,
      title: "Inter-University Hackathon",
      description: "A 24-hour coding challenge.",
      guidelines: "Teams of 3.",
      eligibility: "All undergraduate students.",
      eventType: "HACKATHON",
      mode: "OFFLINE",
      venue: "Main Auditorium",
      onlineLink: null,
      registrationFee: 0,
      prizePool: 50000,
      capacity: 100,
      ...baseDates,
    });

    it("accepts valid OFFLINE and ONLINE events", async () => {
      const offline = await prisma.event.create({ data: validOfflineEvent() });
      expect(offline.id).toBeTruthy();

      const online = await prisma.event.create({
        data: {
          ...validOfflineEvent(),
          mode: "ONLINE",
          venue: null,
          onlineLink: "https://meet.example.com/campus-seminar",
          eventType: "SEMINAR",
          capacity: null,
        },
      });
      expect(online.id).toBeTruthy();
    });

    it("rejects OFFLINE without venue or blank venue", async () => {
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), mode: "OFFLINE", venue: null },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), mode: "OFFLINE", venue: "   " },
        })
      );
    });

    it("rejects ONLINE without onlineLink or blank onlineLink", async () => {
      await expectCheckFailure(() =>
        prisma.event.create({
          data: {
            ...validOfflineEvent(),
            mode: "ONLINE",
            venue: null,
            onlineLink: null,
          },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: {
            ...validOfflineEvent(),
            mode: "ONLINE",
            venue: null,
            onlineLink: "",
          },
        })
      );
    });

    it("rejects negative registrationFee and prizePool", async () => {
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), registrationFee: -10 },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), prizePool: -1 },
        })
      );
    });

    it("rejects capacity <= 0", async () => {
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), capacity: 0 },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), capacity: -5 },
        })
      );
    });

    it("rejects registrationDeadline > eventStart or eventEnd < eventStart", async () => {
      await expectCheckFailure(() =>
        prisma.event.create({
          data: {
            ...validOfflineEvent(),
            registrationDeadline: new Date("2026-12-20T10:00:00.000Z"),
            eventStart: new Date("2026-12-15T10:00:00.000Z"),
          },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: {
            ...validOfflineEvent(),
            eventStart: new Date("2026-12-15T10:00:00.000Z"),
            eventEnd: new Date("2026-12-15T09:00:00.000Z"),
          },
        })
      );
    });

    it("rejects invalid eventType, mode, and status", async () => {
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), eventType: "CONCERT" },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), mode: "HYBRID" },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), status: "APPROVED" },
        })
      );
    });

    it("rejects out-of-range title, description, guidelines, eligibility lengths", async () => {
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), title: "" },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), title: "a".repeat(121) },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), description: "a".repeat(5001) },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), guidelines: "" },
        })
      );
      await expectCheckFailure(() =>
        prisma.event.create({
          data: { ...validOfflineEvent(), eligibility: "a".repeat(501) },
        })
      );
    });
  });

  describe("files, department_messages, and message_reports tables", () => {
    it("rejects non-positive file sizeBytes", async () => {
      await expectCheckFailure(() =>
        prisma.file.create({
          data: {
            ownerId: userId,
            storageKey: "bad-file-0.pdf",
            originalName: "rulebook.pdf",
            mimeType: "application/pdf",
            sizeBytes: 0,
          },
        })
      );
    });

    it("rejects invalid department_messages title/body/status and message_reports reason", async () => {
      await expectCheckFailure(() =>
        prisma.departmentMessage.create({
          data: {
            departmentId: deptId,
            authorId: userId,
            title: "",
            body: "Hello world",
          },
        })
      );
      await expectCheckFailure(() =>
        prisma.departmentMessage.create({
          data: {
            departmentId: deptId,
            authorId: userId,
            title: "Valid title",
            body: "x".repeat(2001),
          },
        })
      );
      await expectCheckFailure(() =>
        prisma.departmentMessage.create({
          data: {
            departmentId: deptId,
            authorId: userId,
            title: "Valid title",
            body: "Valid body",
            status: "ARCHIVED",
          },
        })
      );

      const validMsg = await prisma.departmentMessage.create({
        data: {
          departmentId: deptId,
          authorId: userId,
          title: "Valid Thread",
          body: "Valid body text",
        },
      });

      await expectCheckFailure(() =>
        prisma.messageReport.create({
          data: {
            messageId: validMsg.id,
            reporterId: userId,
            reason: "",
          },
        })
      );
      await expectCheckFailure(() =>
        prisma.messageReport.create({
          data: {
            messageId: validMsg.id,
            reporterId: userId,
            reason: "r".repeat(301),
          },
        })
      );
    });
  });
});
