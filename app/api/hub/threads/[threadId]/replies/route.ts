import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { serializeHubMessage } from "@/lib/hub/queries";
import { createReplySchema } from "@/lib/hub/validation";
import { formatZodError, parseJsonBody } from "@/lib/http/responses";
import { writeAuditLog } from "@/lib/security/audit";
import { verifyCsrf } from "@/lib/security/csrf";
import {
  enforceGeneralApiRateLimit,
  enforceMessageRateLimit,
} from "@/lib/security/rateLimit";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> }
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

  const { threadId } = await params;
  const parent = await prisma.departmentMessage.findUnique({
    where: { id: threadId },
    select: {
      id: true,
      parentId: true,
      departmentId: true,
      status: true,
    },
  });

  if (!parent || parent.parentId !== null) {
    return NextResponse.json({ error: "Thread not found" }, { status: 404 });
  }

  if (parent.status === "DELETED") {
    return NextResponse.json(
      { error: "Cannot reply to a deleted thread" },
      { status: 400 }
    );
  }

  if (!authorize(user, "hub:post", { departmentId: parent.departmentId })) {
    return NextResponse.json(
      {
        error:
          "You can only post in your own department channel while your account is active",
      },
      { status: 403 }
    );
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = createReplySchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const postLimited = await enforceMessageRateLimit(user.id);
  if (postLimited) return postLimited;

  const created = await prisma.$transaction(async (tx) => {
    const reply = await tx.departmentMessage.create({
      data: {
        departmentId: parent.departmentId,
        authorId: user.id,
        parentId: parent.id,
        title: null,
        body: parsed.data.body,
        status: "VISIBLE",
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
        action: "HUB_REPLY_CREATED",
        entityType: "DEPARTMENT_MESSAGE",
        entityId: reply.id,
        metadata: { threadId: parent.id },
      },
      tx
    );

    return reply;
  });

  return NextResponse.json(
    { reply: serializeHubMessage(created, user.role) },
    { status: 201 }
  );
}
