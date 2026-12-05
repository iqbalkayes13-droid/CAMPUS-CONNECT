import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { reportMessageSchema } from "@/lib/hub/validation";
import { formatZodError, parseJsonBody } from "@/lib/http/responses";
import { writeAuditLog } from "@/lib/security/audit";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

export async function POST(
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

  if (!authorize(user, "hub:report")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = reportMessageSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const { id: messageId } = await params;

  const message = await prisma.departmentMessage.findUnique({
    where: { id: messageId },
    select: { id: true },
  });

  if (!message) {
    return NextResponse.json({ error: "Message not found" }, { status: 404 });
  }

  const existing = await prisma.messageReport.findUnique({
    where: {
      messageId_reporterId: { messageId, reporterId: user.id },
    },
    select: { id: true },
  });

  if (existing) {
    return NextResponse.json(
      { error: "You have already reported this message" },
      { status: 409 }
    );
  }

  try {
    const report = await prisma.$transaction(async (tx) => {
      const created = await tx.messageReport.create({
        data: {
          messageId,
          reporterId: user.id,
          reason: parsed.data.reason,
        },
      });

      await writeAuditLog(
        {
          actorId: user.id,
          action: "HUB_MESSAGE_REPORTED",
          entityType: "DEPARTMENT_MESSAGE",
          entityId: messageId,
          metadata: { reason: parsed.data.reason },
        },
        tx
      );

      return created;
    });

    return NextResponse.json({ reportId: report.id }, { status: 201 });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "You have already reported this message" },
        { status: 409 }
      );
    }
    throw err;
  }
}
