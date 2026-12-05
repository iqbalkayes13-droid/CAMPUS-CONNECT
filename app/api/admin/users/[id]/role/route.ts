import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import {
  createSession,
  getCurrentUser,
  setSessionCookie,
} from "@/lib/auth/session";
import {
  formatZodError,
  parseJsonBody,
  serializeSafeUser,
} from "@/lib/http/responses";
import { writeAuditLog } from "@/lib/security/audit";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";
import { roleChangeSchema } from "@/lib/security/validation";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const generalLimited = await enforceGeneralApiRateLimit(request);
  if (generalLimited) return generalLimited;

  const csrf = verifyCsrf(request, { requireDoubleSubmit: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const actor = await getCurrentUser(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: targetUserId } = await params;

  if (!authorize(actor, "user:change_role", { userId: targetUserId })) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = roleChangeSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const existing = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, role: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const nextRole = parsed.data.role;

  const updated = await prisma.$transaction(async (tx) => {
    const userRow = await tx.user.update({
      where: { id: targetUserId },
      data: { role: nextRole },
      include: {
        university: { select: { id: true, code: true, name: true } },
        department: { select: { id: true, code: true, name: true } },
      },
    });

    // Rotate/invalidate all active sessions on role change so old privileges cannot persist.
    await tx.session.deleteMany({
      where: { userId: targetUserId },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "USER_ROLE_CHANGED",
        entityType: "USER",
        entityId: targetUserId,
        metadata: {
          fromRole: existing.role,
          toRole: nextRole,
        },
      },
      tx
    );

    return userRow;
  });

  const response = NextResponse.json(
    { user: serializeSafeUser(updated) },
    { status: 200 }
  );

  if (targetUserId === actor.id) {
    const rotated = await createSession(targetUserId);
    setSessionCookie(response, rotated.rawToken, rotated.expiresAt);
  }

  return response;
}
