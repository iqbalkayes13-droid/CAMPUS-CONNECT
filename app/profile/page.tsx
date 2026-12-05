import Link from "next/link";
import { redirect } from "next/navigation";
import prisma from "@/lib/db";
import { AcademicPill, EventModeBadge, EventTypeBadge } from "@/components/Badges";
import { EmptyState } from "@/components/States";
import { formatProfileBadge } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { formatDateTimeUtc } from "@/lib/events/format";
import ProfileEditor from "./ProfileEditor";

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const [universities, departments, registrations] = await Promise.all([
    prisma.university.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    prisma.department.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    prisma.registration.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        event: {
          select: {
            id: true,
            title: true,
            eventType: true,
            mode: true,
            eventStart: true,
            status: true,
          },
        },
      },
    }),
  ]);

  const badge = formatProfileBadge({
    universityCode: user.university.code,
    departmentCode: user.department.code,
    degreeLevel: user.degreeLevel,
  });

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 space-y-8">
      <section className="ec-card p-6 space-y-4 text-center sm:text-left">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
            Academic Profile
          </p>
          <h1 className="text-3xl font-bold">{user.name}</h1>
          <div className="pt-1">
            <AcademicPill label={badge} large />
          </div>
        </div>
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          {user.email} • Role: {user.role}
        </p>
      </section>

      <section className="ec-card p-6 space-y-4">
        <h2 className="text-xl font-bold">Edit Profile</h2>
        <ProfileEditor
          initialUser={{
            name: user.name,
            email: user.email,
            role: user.role,
            universityId: user.universityId,
            departmentId: user.departmentId,
            degreeLevel: user.degreeLevel as "BACHELORS" | "MASTERS",
            badge,
          }}
          universities={universities}
          departments={departments}
        />
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold">My Registrations ({registrations.length})</h2>
        {registrations.length === 0 ? (
          <EmptyState
            title="No registrations yet"
            description="Browse upcoming university events and register in one click."
            action={
              <Link href="/events" className="ec-btn ec-btn-primary">
                Explore Events
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {registrations.map((r) => (
              <article
                key={r.id}
                className="ec-card p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <EventTypeBadge eventType={r.event.eventType} />
                    <EventModeBadge mode={r.event.mode} />
                  </div>
                  <h3 className="text-base font-bold">
                    <Link href={`/events/${r.event.id}`} className="hover:underline">
                      {r.event.title}
                    </Link>
                  </h3>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    Starts: {formatDateTimeUtc(r.event.eventStart)}
                  </p>
                </div>
                <Link href={`/events/${r.event.id}`} className="ec-btn ec-btn-outline text-sm">
                  View
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
