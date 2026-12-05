import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import {
  formatZodError,
  parseJsonBody,
  serializeSafeUser,
} from "@/lib/http/responses";
import { writeAuditLog } from "@/lib/security/audit";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

const statusSchema = z
  .object({
    status: z.enum(["ACTIVE", "SUSPENDED"]),
  })
  .strict();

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

  const actor = await getCurrentUser(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: targetUserId } = await params;

  if (!authorize(actor, "user:change_status", { userId: targetUserId })) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = statusSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const existing = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, status: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const nextStatus = parsed.data.status;

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.user.update({
      where: { id: targetUserId },
      data: { status: nextStatus },
      include: {
        university: { select: { id: true, code: true, name: true } },
        department: { select: { id: true, code: true, name: true } },
      },
    });

    if (nextStatus === "SUSPENDED") {
      await tx.session.deleteMany({
        where: { userId: targetUserId },
      });
    }

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "USER_STATUS_CHANGED",
        entityType: "USER",
        entityId: targetUserId,
        metadata: { fromStatus: existing.status, toStatus: nextStatus },
      },
      tx
    );

    return row;
  });

  return NextResponse.json(
    { user: serializeSafeUser(updated) },
    { status: 200 }
  );
}
