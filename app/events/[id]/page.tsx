import Link from "next/link";
import { notFound } from "next/navigation";
import prisma from "@/lib/db";
import {
  AcademicPill,
  EventModeBadge,
  EventStatusBadge,
  EventTypeBadge,
} from "@/components/Badges";
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  GlobeIcon,
  MapPinIcon,
} from "@/components/Icons";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import {
  formatDateTimeUtc,
  formatDeadlineCountdown,
  formatFee,
  formatPrize,
  isDeadlinePassed,
  isDeadlineUrgent,
} from "@/lib/events/format";
import { isSafeHttpUrl } from "@/lib/security/validation";
import EventActionsClient from "./EventActionsClient";
import RegisterButton from "./RegisterButton";

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      hostUniversity: { select: { id: true, code: true, name: true } },
      department: { select: { id: true, code: true, name: true } },
      organizer: { select: { id: true, name: true } },
      rulebookFile: {
        select: { id: true, originalName: true, sizeBytes: true },
      },
      _count: { select: { registrations: true } },
    },
  });

  if (!event) {
    notFound();
  }

  const user = await getCurrentUser();
  if (
    !authorize(user, "event:read", {
      status: event.status,
      organizerId: event.organizerId,
    })
  ) {
    notFound();
  }

  const existingRegistration = user
    ? await prisma.registration.findUnique({
        where: { eventId_userId: { eventId: event.id, userId: user.id } },
        select: { id: true },
      })
    : null;

  const isCancelled = event.status === "CANCELLED";
  const isPublished = event.status === "PUBLISHED";
  const isPastDeadline = isDeadlinePassed(event.registrationDeadline);
  const urgent = !isCancelled && isDeadlineUrgent(event.registrationDeadline);
  const isFull =
    event.capacity !== null && event._count.registrations >= event.capacity;

  let disabledReason: string | null = null;
  if (isCancelled) {
    disabledReason = "This event has been cancelled. Registration is closed.";
  } else if (!isPublished) {
    disabledReason = `Registration unavailable while status is ${event.status}.`;
  } else if (isPastDeadline) {
    disabledReason = "Registration deadline has passed.";
  } else if (isFull) {
    disabledReason = "Event has reached full capacity.";
  }

  const canEdit = authorize(user, "event:update", {
    organizerId: event.organizerId,
    status: event.status,
  });
  const isOwner = Boolean(user && user.id === event.organizerId);
  const isAdmin = Boolean(user && user.role === "ADMIN");

  const safeOnlineLink =
    event.onlineLink && isSafeHttpUrl(event.onlineLink)
      ? event.onlineLink
      : null;
  const safeRegUrl =
    event.registrationUrl && isSafeHttpUrl(event.registrationUrl)
      ? event.registrationUrl
      : null;
  const safeRulebookUrl =
    event.rulebookUrl && isSafeHttpUrl(event.rulebookUrl)
      ? event.rulebookUrl
      : null;

  const registrationCard = (
    <div className="ec-card p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
            Registration Fee
          </p>
          {event.registrationFee <= 0 ? (
            <p
              className="inline-flex items-center gap-1.5 text-lg font-bold"
              style={{ color: "var(--success)" }}
            >
              <CheckCircleIcon className="h-5 w-5" />
              <span>Free</span>
            </p>
          ) : (
            <p className="text-lg font-bold">{formatFee(event.registrationFee)}</p>
          )}
        </div>
        <div className="text-right">
          <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
            Prize Pool
          </p>
          <p className="text-xl font-bold" style={{ color: "var(--gold)" }}>
            {event.prizePool > 0 ? formatPrize(event.prizePool) : "—"}
          </p>
        </div>
      </div>

      <div
        className="flex items-center gap-2 text-sm font-medium pt-3"
        style={{
          borderTop: "1px solid var(--border)",
          color: urgent ? "var(--warning)" : "var(--muted)",
        }}
      >
        <ClockIcon className="h-4 w-4 shrink-0" />
        <span>{formatDeadlineCountdown(event.registrationDeadline)}</span>
      </div>

      {user ? (
        <RegisterButton
          eventId={event.id}
          initialRegistered={Boolean(existingRegistration)}
          initialCount={event._count.registrations}
          capacity={event.capacity}
          disabledReason={disabledReason}
        />
      ) : isCancelled ? (
        <p className="text-sm font-semibold" style={{ color: "var(--danger)" }}>
          {disabledReason}
        </p>
      ) : (
        <Link href="/login" className="ec-btn ec-btn-cta w-full text-base">
          Log in to Register
        </Link>
      )}
    </div>
  );

  return (
    <>
      <main className="mx-auto max-w-6xl px-4 py-6 pb-28 lg:pb-10 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/events" className="ec-btn ec-btn-outline text-sm">
            <ArrowLeftIcon className="h-4 w-4" />
            <span>Back to Events</span>
          </Link>
          {canEdit ? (
            <Link href={`/events/${event.id}/edit`} className="ec-btn ec-btn-primary text-sm">
              Edit Event
            </Link>
          ) : null}
        </div>

        {isCancelled ? (
          <div
            role="alert"
            className="ec-card p-4 flex items-center gap-3 font-semibold"
            style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
          >
            <AlertCircleIcon className="h-5 w-5 shrink-0" />
            <span>Event Cancelled: Registration is closed for this event.</span>
          </div>
        ) : null}

        {event.status === "REJECTED" && (isOwner || isAdmin) ? (
          <div
            role="alert"
            className="ec-card p-4 space-y-1"
            style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
          >
            <div className="flex items-center gap-2 font-bold">
              <AlertCircleIcon className="h-5 w-5 shrink-0" />
              <span>Rejected by Moderator</span>
            </div>
            <p className="text-sm">
              Reason: {event.rejectionReason ?? "No reason recorded."}
            </p>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Edit the event to fix the issue and resubmit for approval.
            </p>
          </div>
        ) : null}

        {event.status === "PENDING_APPROVAL" && (isOwner || isAdmin) ? (
          <div
            className="ec-card p-4 flex items-center gap-3 text-sm font-medium"
            style={{ borderColor: "var(--warning)", color: "var(--warning)" }}
          >
            <ClockIcon className="h-5 w-5 shrink-0" />
            <span>
              Pending Admin Approval: editing is locked and the event is hidden from public listings until reviewed.
            </span>
          </div>
        ) : null}

        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <EventTypeBadge eventType={event.eventType} />
            <EventModeBadge mode={event.mode} />
            <AcademicPill label={`${event.hostUniversity.code} - ${event.hostUniversity.name}`} />
            <AcademicPill label={`${event.department.code} - ${event.department.name}`} />
            <EventStatusBadge status={event.status} />
          </div>

          <h1
            className={`text-3xl sm:text-4xl font-bold tracking-tight ${
              isCancelled ? "line-through" : ""
            }`}
          >
            {event.title}
          </h1>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Organized by {event.organizer.name}
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="lg:col-span-2 space-y-5 min-w-0">
            <section className="ec-card p-5 space-y-3">
              <h2 className="text-xl font-bold">About This Event</h2>
              <p className="whitespace-pre-wrap text-base">{event.description}</p>
            </section>

            <section className="ec-card p-5 space-y-3">
              <h2 className="text-xl font-bold">Schedule &amp; Venue / Access</h2>
              <div className="space-y-2 text-sm">
                <p className="flex items-center gap-2">
                  <CalendarIcon className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>Starts:</strong> {formatDateTimeUtc(event.eventStart)} —{" "}
                    <strong>Ends:</strong> {formatDateTimeUtc(event.eventEnd)}
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <ClockIcon className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>Registration Deadline:</strong>{" "}
                    {formatDateTimeUtc(event.registrationDeadline)}
                  </span>
                </p>
                {event.mode === "OFFLINE" ? (
                  <p className="flex items-center gap-2">
                    <MapPinIcon className="h-4 w-4 shrink-0" />
                    <span>
                      <strong>Venue:</strong> {event.venue}
                    </span>
                  </p>
                ) : (
                  <p className="flex items-center gap-2">
                    <GlobeIcon className="h-4 w-4 shrink-0" />
                    <span>
                      <strong>Online Link:</strong>{" "}
                      {safeOnlineLink ? (
                        <a
                          href={safeOnlineLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ec-link break-all inline-flex items-center min-h-[44px]"
                        >
                          {safeOnlineLink}
                        </a>
                      ) : (
                        "Shared after registration"
                      )}
                    </span>
                  </p>
                )}
              </div>
            </section>

            <section className="ec-card p-5 space-y-4">
              <div>
                <h2 className="text-xl font-bold">Guidelines</h2>
                <p className="mt-2 whitespace-pre-wrap text-base">
                  {event.guidelines}
                </p>
              </div>
              <div
                className="pt-4"
                style={{ borderTop: "1px solid var(--border)" }}
              >
                <h2 className="text-xl font-bold">Eligibility</h2>
                <p className="mt-2 whitespace-pre-wrap text-base">
                  {event.eligibility}
                </p>
              </div>
            </section>

            {safeRulebookUrl || event.rulebookFile || safeRegUrl ? (
              <section className="ec-card p-5 space-y-3">
                <h2 className="text-xl font-bold">Rulebook &amp; Links</h2>
                <div className="flex flex-wrap gap-3">
                  {safeRulebookUrl ? (
                    <a
                      href={safeRulebookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ec-btn ec-btn-outline text-sm"
                    >
                      Open Rulebook URL
                    </a>
                  ) : null}
                  {event.rulebookFile ? (
                    <a
                      href={`/api/files/${event.rulebookFile.id}`}
                      className="ec-btn ec-btn-outline text-sm"
                    >
                      Download PDF ({event.rulebookFile.originalName})
                    </a>
                  ) : null}
                  {safeRegUrl ? (
                    <a
                      href={safeRegUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ec-btn ec-btn-outline text-sm"
                    >
                      External Registration Link
                    </a>
                  ) : null}
                </div>
              </section>
            ) : null}

            <EventActionsClient
              eventId={event.id}
              status={event.status}
              isOwner={isOwner}
              isAdmin={isAdmin}
            />
          </div>

          <aside className="hidden lg:block lg:col-span-1 sticky top-20">
            {registrationCard}
          </aside>
        </div>
      </main>

      {/* Mobile sticky bottom registration bar */}
      <div
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 px-4 py-3"
        style={{
          backgroundColor: "var(--surface)",
          borderTop: "1px solid var(--border)",
        }}
      >
        {user ? (
          <RegisterButton
            eventId={event.id}
            initialRegistered={Boolean(existingRegistration)}
            initialCount={event._count.registrations}
            capacity={event.capacity}
            disabledReason={disabledReason}
          />
        ) : isCancelled ? (
          <p className="text-sm font-semibold" style={{ color: "var(--danger)" }}>
            {disabledReason}
          </p>
        ) : (
          <Link href="/login" className="ec-btn ec-btn-cta w-full text-base">
            Log in to Register
          </Link>
        )}
      </div>
    </>
  );
}
