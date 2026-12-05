import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getDepartmentByCode,
  getDepartmentThreads,
  serializeHubMessage,
} from "@/lib/hub/queries";
import { createThreadSchema } from "@/lib/hub/validation";
import { formatZodError, parseJsonBody } from "@/lib/http/responses";
import { writeAuditLog } from "@/lib/security/audit";
import { verifyCsrf } from "@/lib/security/csrf";
import {
  enforceGeneralApiRateLimit,
  enforceMessageRateLimit,
} from "@/lib/security/rateLimit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authorize(user, "hub:read")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { code } = await params;
  const department = await getDepartmentByCode(code);
  if (!department) {
    return NextResponse.json(
      { error: "Department channel not found" },
      { status: 404 }
    );
  }

  const threads = await getDepartmentThreads(department.id, user.role);
  return NextResponse.json(
    {
      department,
      canPost: authorize(user, "hub:post", { departmentId: department.id }),
      threads,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> }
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

  const { code } = await params;
  const department = await getDepartmentByCode(code);
  if (!department) {
    return NextResponse.json(
      { error: "Department channel not found" },
      { status: 404 }
    );
  }

  if (!authorize(user, "hub:post", { departmentId: department.id })) {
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

  const parsed = createThreadSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const postLimited = await enforceMessageRateLimit(user.id);
  if (postLimited) return postLimited;

  const created = await prisma.$transaction(async (tx) => {
    const msg = await tx.departmentMessage.create({
      data: {
        departmentId: department.id,
        authorId: user.id,
        parentId: null,
        title: parsed.data.title,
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
        action: "HUB_THREAD_CREATED",
        entityType: "DEPARTMENT_MESSAGE",
        entityId: msg.id,
        metadata: { departmentCode: department.code },
      },
      tx
    );

    return msg;
  });

  return NextResponse.json(
    { thread: serializeHubMessage(created, user.role) },
    { status: 201 }
  );
}
