import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import {
  formatZodError,
  parseJsonBody,
  serializeSafeUser,
} from "@/lib/http/responses";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";
import { profileUpdateSchema } from "@/lib/security/validation";

export async function GET(request: Request) {
  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authorize(user, "profile:read", { userId: user.id })) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json(
    { user: serializeSafeUser(user) },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: Request) {
  const generalLimited = await enforceGeneralApiRateLimit(request);
  if (generalLimited) return generalLimited;

  const csrf = verifyCsrf(request, { requireDoubleSubmit: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authorize(user, "profile:update", { userId: user.id })) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = profileUpdateSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const { name, universityId, departmentId, degreeLevel } = parsed.data;

  const [university, department] = await Promise.all([
    prisma.university.findUnique({ where: { id: universityId } }),
    prisma.department.findUnique({ where: { id: departmentId } }),
  ]);

  if (!university) {
    return NextResponse.json(
      {
        error: "Validation failed",
        fieldErrors: { universityId: "Selected university was not found" },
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

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      name,
      universityId,
      departmentId,
      degreeLevel,
    },
    include: {
      university: { select: { id: true, code: true, name: true } },
      department: { select: { id: true, code: true, name: true } },
    },
  });

  return NextResponse.json({ user: serializeSafeUser(updated) }, { status: 200 });
}
