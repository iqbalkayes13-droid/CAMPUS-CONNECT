import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { parseEventFilterParams, queryPublicEvents } from "@/lib/events/queries";
import { eventInputSchema } from "@/lib/events/validation";
import { formatZodError, parseJsonBody } from "@/lib/http/responses";
import { writeAuditLog } from "@/lib/security/audit";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

export async function GET(request: Request) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const url = new URL(request.url);
  const filters = parseEventFilterParams(url.searchParams);
  const result = await queryPublicEvents(filters);

  return NextResponse.json(result, { status: 200 });
}

export async function POST(request: Request) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const csrf = verifyCsrf(request, { requireDoubleSubmit: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authorize(user, "event:create")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = eventInputSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const data = parsed.data;

  const [university, department, rulebookFile] = await Promise.all([
    prisma.university.findUnique({ where: { id: data.hostUniversityId } }),
    prisma.department.findUnique({ where: { id: data.departmentId } }),
    data.rulebookFileId
      ? prisma.file.findUnique({ where: { id: data.rulebookFileId } })
      : Promise.resolve(null),
  ]);

  if (!university) {
    return NextResponse.json(
      {
        error: "Validation failed",
        fieldErrors: { hostUniversityId: "Selected university was not found" },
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

  if (data.rulebookFileId) {
    if (!rulebookFile) {
      return NextResponse.json(
        {
          error: "Validation failed",
          fieldErrors: { rulebookFileId: "Uploaded rulebook file was not found" },
        },
        { status: 400 }
      );
    }
    if (rulebookFile.ownerId !== user.id && user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const initialStatus = user.role === "ADMIN" ? "PUBLISHED" : "DRAFT";

  const created = await prisma.$transaction(async (tx) => {
    const event = await tx.event.create({
      data: {
        organizerId: user.id,
        departmentId: data.departmentId,
        hostUniversityId: data.hostUniversityId,
        title: data.title,
        description: data.description,
        guidelines: data.guidelines,
        eligibility: data.eligibility,
        eventType: data.eventType,
        mode: data.mode,
        venue: data.mode === "OFFLINE" ? data.venue : null,
        onlineLink: data.mode === "ONLINE" ? data.onlineLink : null,
        registrationFee: data.registrationFee,
        prizePool: data.prizePool,
        capacity: data.capacity,
        registrationUrl: data.registrationUrl,
        rulebookUrl: data.rulebookUrl,
        rulebookFileId: data.rulebookFileId,
        registrationDeadline: data.registrationDeadline,
        eventStart: data.eventStart,
        eventEnd: data.eventEnd,
        status: initialStatus,
        reviewedById: initialStatus === "PUBLISHED" ? user.id : null,
        reviewedAt: initialStatus === "PUBLISHED" ? new Date() : null,
      },
      include: {
        hostUniversity: { select: { id: true, code: true, name: true } },
        department: { select: { id: true, code: true, name: true } },
        organizer: { select: { id: true, name: true } },
      },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        action: "EVENT_CREATED",
        entityType: "EVENT",
        entityId: event.id,
        metadata: { status: initialStatus },
      },
      tx
    );

    return event;
  });

  return NextResponse.json({ event: created }, { status: 201 });
}
