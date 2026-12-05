import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { serializeHubMessage } from "@/lib/hub/queries";
import { moderateMessageSchema } from "@/lib/hub/validation";
import { formatZodError, parseJsonBody } from "@/lib/http/responses";
import { writeAuditLog } from "@/lib/security/audit";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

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

  if (!authorize(user, "hub:moderate")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = moderateMessageSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const { id: messageId } = await params;
  const existing = await prisma.departmentMessage.findUnique({
    where: { id: messageId },
    select: { id: true, status: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "Message not found" }, { status: 404 });
  }

  const { action, reason } = parsed.data;
  const nextStatus =
    action === "HIDE" ? "HIDDEN" : action === "UNHIDE" ? "VISIBLE" : "DELETED";

  const updated = await prisma.$transaction(async (tx) => {
    const msg = await tx.departmentMessage.update({
      where: { id: messageId },
      data: {
        status: nextStatus,
        hiddenById: action === "UNHIDE" ? null : user.id,
        hiddenReason:
          action === "UNHIDE"
            ? null
            : action === "HIDE"
            ? reason!
            : reason || "Deleted by moderator",
      },
      include: {
        author: {
          select: {
            id: true,
            name: true,
            role: true,
            university: { select: { code: true } },
            department: { select: { code: true } },
          },
        },
        _count: { select: { replies: true, reports: true } },
      },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        action:
          action === "HIDE"
            ? "HUB_MESSAGE_HIDDEN"
            : action === "UNHIDE"
            ? "HUB_MESSAGE_UNHIDDEN"
            : "HUB_MESSAGE_DELETED",
        entityType: "DEPARTMENT_MESSAGE",
        entityId: messageId,
        metadata: {
          fromStatus: existing.status,
          toStatus: nextStatus,
          reason: reason ?? null,
        },
      },
      tx
    );

    return msg;
  });

  return NextResponse.json(
    { message: serializeHubMessage(updated, user.role) },
    { status: 200 }
  );
}
