import Link from "next/link";
import { redirect } from "next/navigation";
import prisma from "@/lib/db";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import MyEventsTabs from "./MyEventsTabs";

export default async function MyEventsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const events = await prisma.event.findMany({
    where: user.role === "ADMIN" ? {} : { organizerId: user.id },
    orderBy: { updatedAt: "desc" },
    include: {
      hostUniversity: { select: { code: true } },
      department: { select: { code: true } },
      _count: { select: { registrations: true } },
    },
  });

  const summaries = events.map((ev) => ({
    id: ev.id,
    title: ev.title,
    status: ev.status,
    eventType: ev.eventType,
    universityCode: ev.hostUniversity.code,
    departmentCode: ev.department.code,
    registrationsCount: ev._count.registrations,
    rejectionReason: ev.rejectionReason,
    canEdit: authorize(user, "event:update", {
      organizerId: ev.organizerId,
      status: ev.status,
    }),
  }));

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">My Organized Events</h1>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
            Track drafts, pending reviews, rejections, and published events.
          </p>
        </div>
        <Link href="/events/new" className="ec-btn ec-btn-primary">
          Create Event
        </Link>
      </header>

      <MyEventsTabs events={summaries} />
    </main>
  );
}
