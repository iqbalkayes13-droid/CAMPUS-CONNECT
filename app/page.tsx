import Link from "next/link";
import prisma from "@/lib/db";
import EventCard from "@/components/EventCard";
import { EmptyState } from "@/components/States";

export default async function HomePage() {
  const upcomingEvents = await prisma.event.findMany({
    where: {
      status: "PUBLISHED",
      eventStart: { gte: new Date() },
    },
    orderBy: { eventStart: "asc" },
    take: 6,
    select: {
      id: true,
      title: true,
      description: true,
      eventType: true,
      mode: true,
      registrationFee: true,
      prizePool: true,
      capacity: true,
      registrationDeadline: true,
      status: true,
      hostUniversity: { select: { code: true } },
      department: { select: { code: true } },
      _count: { select: { registrations: true } },
    },
  });

  // Fallback to latest 6 published events if fewer than 6 upcoming exist
  const eventsToShow =
    upcomingEvents.length > 0
      ? upcomingEvents
      : await prisma.event.findMany({
          where: { status: "PUBLISHED" },
          orderBy: { eventStart: "desc" },
          take: 6,
          select: {
            id: true,
            title: true,
            description: true,
            eventType: true,
            mode: true,
            registrationFee: true,
            prizePool: true,
            capacity: true,
            registrationDeadline: true,
            status: true,
            hostUniversity: { select: { code: true } },
            department: { select: { code: true } },
            _count: { select: { registrations: true } },
          },
        });

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-10">
      <section className="py-6 sm:py-10 space-y-5">
        <div
          className="h-1 w-20 rounded-full"
          style={{ backgroundColor: "var(--gold)" }}
          aria-hidden="true"
        />
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight max-w-2xl">
          Discover university events and connect across departments.
        </h1>
        <p className="text-base max-w-xl" style={{ color: "var(--muted)" }}>
          Competitions, seminars, workshops, and hackathons across Bangladesh
          universities — with department channels shared across campuses.
        </p>
        <div className="pt-2">
          <Link
            href="/events"
            className="ec-btn ec-btn-primary text-base px-7 py-3.5"
          >
            Explore Events
          </Link>
        </div>
      </section>

      <section aria-labelledby="upcoming-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="upcoming-heading" className="text-2xl font-bold">
            Upcoming Events
          </h2>
          <Link href="/events" className="ec-link text-sm font-semibold inline-flex items-center min-h-[44px] px-2">
            View all events
          </Link>
        </div>

        {eventsToShow.length === 0 ? (
          <EmptyState
            title="No upcoming events yet"
            description="Check back soon or browse past campus events."
            action={
              <Link href="/events" className="ec-btn ec-btn-primary">
                Browse Events
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {eventsToShow.map((ev) => (
              <EventCard key={ev.id} event={ev} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
