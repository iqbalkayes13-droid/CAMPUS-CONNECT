import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

export async function GET(request: Request) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.role !== "ADMIN" || user.status !== "ACTIVE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [pendingQueue, allEvents, groupedCounts] = await Promise.all([
    prisma.event.findMany({
      where: { status: "PENDING_APPROVAL" },
      orderBy: [{ submittedAt: "asc" }, { createdAt: "asc" }],
      include: {
        organizer: { select: { id: true, name: true, email: true } },
        hostUniversity: { select: { code: true, name: true } },
        department: { select: { code: true, name: true } },
      },
    }),
    prisma.event.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        organizer: { select: { id: true, name: true, email: true } },
        hostUniversity: { select: { code: true } },
        department: { select: { code: true } },
        _count: { select: { registrations: true } },
      },
    }),
    prisma.event.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ]);

  const counts: Record<string, number> = {
    DRAFT: 0,
    PENDING_APPROVAL: 0,
    REJECTED: 0,
    PUBLISHED: 0,
    CANCELLED: 0,
  };
  for (const row of groupedCounts) {
    counts[row.status] = row._count._all;
  }

  return NextResponse.json(
    { counts, pendingQueue, allEvents },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
