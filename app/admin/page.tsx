import { redirect } from "next/navigation";
import prisma from "@/lib/db";
import { formatProfileBadge } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import AdminConsoleClient from "./AdminConsoleClient";

export default async function AdminConsolePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role !== "ADMIN" || user.status !== "ACTIVE") {
    redirect("/");
  }

  const [
    groupedCounts,
    pendingQueue,
    allEvents,
    users,
    flaggedMessages,
    auditLogs,
  ] = await Promise.all([
    prisma.event.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.event.findMany({
      where: { status: "PENDING_APPROVAL" },
      orderBy: [{ submittedAt: "asc" }, { createdAt: "asc" }],
      include: {
        organizer: { select: { name: true, email: true } },
        hostUniversity: { select: { code: true } },
        department: { select: { code: true } },
      },
    }),
    prisma.event.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        organizer: { select: { name: true } },
        hostUniversity: { select: { code: true } },
        department: { select: { code: true } },
        _count: { select: { registrations: true } },
      },
    }),
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        degreeLevel: true,
        university: { select: { code: true } },
        department: { select: { code: true } },
      },
    }),
    prisma.departmentMessage.findMany({
      where: {
        OR: [{ status: "HIDDEN" }, { reports: { some: {} } }],
      },
      orderBy: { updatedAt: "desc" },
      include: {
        department: { select: { code: true } },
        author: { select: { name: true } },
        _count: { select: { reports: true } },
      },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        actor: { select: { email: true } },
      },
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

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Admin Console</h1>
        <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
          Moderation queue, user roles, event lifecycle, and audit logs.
        </p>
      </header>

      <AdminConsoleClient
        currentAdminId={user.id}
        counts={counts}
        pendingQueue={pendingQueue.map((e) => ({
          id: e.id,
          title: e.title,
          eventType: e.eventType,
          mode: e.mode,
          submittedAt: e.submittedAt ? e.submittedAt.toISOString() : null,
          createdAt: e.createdAt.toISOString(),
          organizerName: e.organizer.name,
          organizerEmail: e.organizer.email,
          universityCode: e.hostUniversity.code,
          departmentCode: e.department.code,
        }))}
        allEvents={allEvents.map((e) => ({
          id: e.id,
          title: e.title,
          status: e.status,
          eventType: e.eventType,
          organizerName: e.organizer.name,
          universityCode: e.hostUniversity.code,
          departmentCode: e.department.code,
          registrationsCount: e._count.registrations,
        }))}
        users={users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          status: u.status,
          badge: formatProfileBadge({
            universityCode: u.university.code,
            departmentCode: u.department.code,
            degreeLevel: u.degreeLevel,
          }),
        }))}
        flaggedMessages={flaggedMessages.map((m) => ({
          id: m.id,
          departmentCode: m.department.code,
          authorName: m.author.name,
          body: m.body,
          status: m.status,
          hiddenReason: m.hiddenReason,
          reportCount: m._count.reports,
        }))}
        auditLogs={auditLogs.map((l) => ({
          id: l.id,
          action: l.action,
          entityType: l.entityType,
          entityId: l.entityId,
          metadata: l.metadata,
          createdAt: l.createdAt.toISOString(),
          actorEmail: l.actor?.email ?? null,
        }))}
      />
    </main>
  );
}
