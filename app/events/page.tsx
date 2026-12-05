import Link from "next/link";
import prisma from "@/lib/db";
import EventCard from "@/components/EventCard";
import { EmptyState } from "@/components/States";
import { getCurrentUser } from "@/lib/auth/session";
import { formatEventTypeLabel } from "@/lib/events/format";
import {
  parseEventFilterParams,
  queryPublicEvents,
  type EventFilterParams,
} from "@/lib/events/queries";
import {
  ActiveFilterChips,
  DesktopFilterSidebar,
  MobileFilterTriggerAndSheet,
  type ActiveFilterChip,
} from "./EventsFiltersClient";

function buildHrefWithout(
  params: Record<string, string | string[] | undefined>,
  omitKeys: string[]
): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (omitKeys.includes(key) || key === "page") continue;
    const val = Array.isArray(value) ? value[0] : value;
    if (val) sp.set(key, val);
  }
  const qs = sp.toString();
  return qs ? `/events?${qs}` : "/events";
}

function buildPageHref(
  params: Record<string, string | string[] | undefined>,
  page: number
): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "page") continue;
    const val = Array.isArray(value) ? value[0] : value;
    if (val) sp.set(key, val);
  }
  sp.set("page", String(page));
  return `/events?${sp.toString()}`;
}

function buildActiveChips(
  filters: EventFilterParams,
  rawParams: Record<string, string | string[] | undefined>
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  if (filters.q) {
    chips.push({
      key: "q",
      label: `Keyword: ${filters.q}`,
      removeHref: buildHrefWithout(rawParams, ["q"]),
    });
  }
  if (filters.university) {
    chips.push({
      key: "university",
      label: `University: ${filters.university}`,
      removeHref: buildHrefWithout(rawParams, ["university"]),
    });
  }
  if (filters.department) {
    chips.push({
      key: "department",
      label: `Department: ${filters.department}`,
      removeHref: buildHrefWithout(rawParams, ["department"]),
    });
  }
  if (filters.eventType) {
    chips.push({
      key: "eventType",
      label: `Type: ${formatEventTypeLabel(filters.eventType)}`,
      removeHref: buildHrefWithout(rawParams, ["eventType", "type"]),
    });
  }
  if (filters.mode) {
    chips.push({
      key: "mode",
      label: `Mode: ${filters.mode === "ONLINE" ? "Online" : "Offline"}`,
      removeHref: buildHrefWithout(rawParams, ["mode"]),
    });
  }
  if (filters.fee) {
    chips.push({
      key: "fee",
      label: `Fee: ${filters.fee === "free" ? "Free" : "Paid"}`,
      removeHref: buildHrefWithout(rawParams, ["fee"]),
    });
  }
  if (filters.dateFrom) {
    chips.push({
      key: "dateFrom",
      label: `From: ${filters.dateFrom}`,
      removeHref: buildHrefWithout(rawParams, ["dateFrom"]),
    });
  }
  if (filters.dateTo) {
    chips.push({
      key: "dateTo",
      label: `To: ${filters.dateTo}`,
      removeHref: buildHrefWithout(rawParams, ["dateTo"]),
    });
  }
  if (filters.deadlineSoon) {
    chips.push({
      key: "deadlineSoon",
      label: "Deadline within 7 days",
      removeHref: buildHrefWithout(rawParams, ["deadlineSoon"]),
    });
  }
  if (filters.minPrize !== undefined && filters.minPrize > 0) {
    chips.push({
      key: "minPrize",
      label: `Min prize: BDT ${filters.minPrize.toLocaleString("en-US")}`,
      removeHref: buildHrefWithout(rawParams, ["minPrize"]),
    });
  }
  return chips;
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedParams = await searchParams;
  const filters = parseEventFilterParams(resolvedParams);

  const [user, universities, departments, result] = await Promise.all([
    getCurrentUser(),
    prisma.university.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    prisma.department.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    queryPublicEvents(filters),
  ]);

  const canCreate =
    user && (user.role === "ORGANIZER" || user.role === "ADMIN");
  const chips = buildActiveChips(filters, resolvedParams);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Campus Events</h1>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
            Discover competitions, seminars, workshops, and hackathons across universities.
          </p>
        </div>
        {canCreate ? (
          <Link href="/events/new" className="ec-btn ec-btn-primary">
            Create Event
          </Link>
        ) : null}
      </header>

      <MobileFilterTriggerAndSheet
        filters={filters}
        universities={universities}
        departments={departments}
        activeCount={chips.length}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <DesktopFilterSidebar
          filters={filters}
          universities={universities}
          departments={departments}
        />

        <section
          aria-label="Event results"
          className="lg:col-span-9 space-y-4 min-w-0"
        >
          <ActiveFilterChips chips={chips} />

          <p className="text-sm font-medium" style={{ color: "var(--muted)" }}>
            Showing {result.items.length} of {result.pagination.total} events (Page{" "}
            {result.pagination.page} of {result.pagination.totalPages})
          </p>

          {result.items.length === 0 ? (
            <EmptyState
              title="No events match your filters"
              description="Try removing one or more filters to view all published events."
              action={
                <Link href="/events" className="ec-btn ec-btn-primary">
                  Reset Filters
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {result.items.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          )}

          {result.pagination.totalPages > 1 ? (
            <nav
              aria-label="Pagination"
              className="flex items-center justify-between gap-3 pt-4"
            >
              {result.pagination.page > 1 ? (
                <Link
                  href={buildPageHref(resolvedParams, result.pagination.page - 1)}
                  className="ec-btn ec-btn-outline"
                >
                  Previous
                </Link>
              ) : (
                <span className="ec-btn ec-btn-outline opacity-50" aria-disabled="true">
                  Previous
                </span>
              )}
              <span className="text-sm font-medium" style={{ color: "var(--muted)" }}>
                Page {result.pagination.page} / {result.pagination.totalPages}
              </span>
              {result.pagination.page < result.pagination.totalPages ? (
                <Link
                  href={buildPageHref(resolvedParams, result.pagination.page + 1)}
                  className="ec-btn ec-btn-outline"
                >
                  Next
                </Link>
              ) : (
                <span className="ec-btn ec-btn-outline opacity-50" aria-disabled="true">
                  Next
                </span>
              )}
            </nav>
          ) : null}
        </section>
      </div>
    </main>
  );
}
