import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { eventInputSchema } from "@/lib/events/validation";
import { transitionEvent } from "@/lib/events/workflow";
import { formatZodError, parseJsonBody } from "@/lib/http/responses";
import { writeAuditLog } from "@/lib/security/audit";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const { id } = await params;

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      hostUniversity: { select: { id: true, code: true, name: true } },
      department: { select: { id: true, code: true, name: true } },
      organizer: { select: { id: true, name: true } },
      rulebookFile: {
        select: { id: true, originalName: true, sizeBytes: true },
      },
      _count: { select: { registrations: true } },
    },
  });

  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const user = await getCurrentUser(request);
  if (
    !authorize(user, "event:read", {
      status: event.status,
      organizerId: event.organizerId,
    })
  ) {
    return NextResponse.json(
      { error: user ? "Forbidden" : "Unauthorized" },
      { status: user ? 403 : 401 }
    );
  }

  let isRegistered = false;
  if (user) {
    const reg = await prisma.registration.findUnique({
      where: {
        eventId_userId: { eventId: event.id, userId: user.id },
      },
      select: { id: true },
    });
    isRegistered = Boolean(reg);
  }

  return NextResponse.json({ event, isRegistered }, { status: 200 });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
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

  const { id } = await params;

  const existing = await prisma.event.findUnique({
    where: { id },
  });

  if (!existing) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  if (
    !authorize(user, "event:update", {
      organizerId: existing.organizerId,
      status: existing.status,
    })
  ) {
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

  const nextVenue = data.mode === "OFFLINE" ? data.venue : null;
  const nextOnlineLink = data.mode === "ONLINE" ? data.onlineLink : null;

  // Editing a PUBLISHED event's dates, fee, mode, link or venue routes through transitionEvent() back to PENDING_APPROVAL.
  const sensitiveChanged =
    existing.status === "PUBLISHED" &&
    user.role !== "ADMIN" &&
    (existing.registrationDeadline.getTime() !==
      data.registrationDeadline.getTime() ||
      existing.eventStart.getTime() !== data.eventStart.getTime() ||
      existing.eventEnd.getTime() !== data.eventEnd.getTime() ||
      existing.registrationFee !== data.registrationFee ||
      existing.mode !== data.mode ||
      existing.onlineLink !== nextOnlineLink ||
      existing.venue !== nextVenue);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.event.update({
      where: { id },
      data: {
        departmentId: data.departmentId,
        hostUniversityId: data.hostUniversityId,
        title: data.title,
        description: data.description,
        guidelines: data.guidelines,
        eligibility: data.eligibility,
        eventType: data.eventType,
        mode: data.mode,
        venue: nextVenue,
        onlineLink: nextOnlineLink,
        registrationFee: data.registrationFee,
        prizePool: data.prizePool,
        capacity: data.capacity,
        registrationUrl: data.registrationUrl,
        rulebookUrl: data.rulebookUrl,
        rulebookFileId: data.rulebookFileId,
        registrationDeadline: data.registrationDeadline,
        eventStart: data.eventStart,
        eventEnd: data.eventEnd,
      },
    });

    if (sensitiveChanged) {
      const transitioned = await transitionEvent({
        eventId: id,
        action: "REVERT_ON_EDIT",
        actor: user,
        tx,
      });
      if (!transitioned.ok) {
        throw new Error(transitioned.error);
      }
    } else {
      await writeAuditLog(
        {
          actorId: user.id,
          action: "EVENT_UPDATED",
          entityType: "EVENT",
          entityId: id,
          metadata: { status: existing.status },
        },
        tx
      );
    }

    return tx.event.findUniqueOrThrow({
      where: { id },
      include: {
        hostUniversity: { select: { id: true, code: true, name: true } },
        department: { select: { id: true, code: true, name: true } },
        organizer: { select: { id: true, name: true } },
        rulebookFile: {
          select: { id: true, originalName: true, sizeBytes: true },
        },
      },
    });
  });

  return NextResponse.json({ event: updated }, { status: 200 });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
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

  const { id } = await params;

  const existing = await prisma.event.findUnique({
    where: { id },
    select: { id: true, title: true, status: true, organizerId: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  if (!authorize(user, "event:delete", { organizerId: existing.organizerId })) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.event.delete({ where: { id } });
    await writeAuditLog(
      {
        actorId: user.id,
        action: "EVENT_DELETED",
        entityType: "EVENT",
        entityId: id,
        metadata: { title: existing.title, status: existing.status },
      },
      tx
    );
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
