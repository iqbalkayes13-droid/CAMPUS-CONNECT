import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

export async function GET(request: Request) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authorize(user, "hub:read")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const departments = await prisma.department.findMany({
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      _count: {
        select: {
          messages: {
            where: { parentId: null },
          },
        },
      },
    },
  });

  return NextResponse.json(
    {
      departments: departments.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        threadCount: d._count.messages,
        canPost: authorize(user, "hub:post", { departmentId: d.id }),
      })),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
