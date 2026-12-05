import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { serializeSafeUser } from "@/lib/http/responses";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

export async function GET(request: Request) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authorize(user, "user:list")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const users = await prisma.user.findMany({
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      degreeLevel: true,
      universityId: true,
      departmentId: true,
      isDemo: true,
      createdAt: true,
      university: { select: { id: true, code: true, name: true } },
      department: { select: { id: true, code: true, name: true } },
    },
  });

  return NextResponse.json(
    {
      users: users.map((u) => ({
        ...serializeSafeUser(u),
        isDemo: u.isDemo,
        createdAt: u.createdAt,
      })),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
