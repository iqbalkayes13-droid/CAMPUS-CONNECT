import Link from "next/link";
import {
  formatDeadlineCountdown,
  formatFee,
  formatPrize,
  isDeadlineUrgent,
} from "@/lib/events/format";
import {
  AcademicPill,
  EventModeBadge,
  EventStatusBadge,
  EventTypeBadge,
} from "./Badges";
import { CheckCircleIcon, ClockIcon } from "./Icons";

export interface EventCardData {
  id: string;
  title: string;
  description: string;
  eventType: string;
  mode: string;
  registrationFee: number;
  prizePool: number;
  capacity: number | null;
  registrationDeadline: Date;
  status: string;
  hostUniversity: { code: string };
  department: { code: string };
  _count: { registrations: number };
}

export default function EventCard({ event }: { event: EventCardData }) {
  const isCancelled = event.status === "CANCELLED";
  const isFree = event.registrationFee <= 0;
  const urgent = !isCancelled && isDeadlineUrgent(event.registrationDeadline);
  const countdownText = formatDeadlineCountdown(event.registrationDeadline);

  return (
    <article className="ec-card ec-card-interactive p-5 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <EventTypeBadge eventType={event.eventType} />
          <EventModeBadge mode={event.mode} />
          <AcademicPill label={event.hostUniversity.code} />
          <AcademicPill label={event.department.code} />
          {isCancelled ? <EventStatusBadge status="CANCELLED" /> : null}
        </div>

        <h3
          className={`text-lg font-bold leading-snug ${
            isCancelled ? "line-through" : ""
          }`}
        >
          <Link
            href={`/events/${event.id}`}
            className="hover:underline focus-visible:underline"
          >
            {event.title}
          </Link>
        </h3>

        <p className="text-sm line-clamp-2" style={{ color: "var(--muted)" }}>
          {event.description}
        </p>
      </div>

      <div
        className="space-y-3 pt-3"
        style={{ borderTop: "1px solid var(--border)" }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-sm font-semibold">
            {isFree ? (
              <span
                className="inline-flex items-center gap-1.5"
                style={{ color: "var(--success)" }}
              >
                <CheckCircleIcon className="h-4 w-4" />
                <span>Free</span>
              </span>
            ) : (
              <span>{formatFee(event.registrationFee)}</span>
            )}
          </div>

          <div className="text-right">
            {event.prizePool > 0 ? (
              <span
                className="text-xl font-bold tracking-tight"
                style={{ color: "var(--gold)" }}
              >
                {formatPrize(event.prizePool)}
              </span>
            ) : (
              <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                No cash prize
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
          <span
            className="inline-flex items-center gap-1.5"
            style={{ color: urgent ? "var(--warning)" : "var(--muted)" }}
          >
            <ClockIcon className="h-3.5 w-3.5" />
            <span>{countdownText}</span>
          </span>
          <span style={{ color: "var(--muted)" }}>
            {event.capacity
              ? `${event._count.registrations}/${event.capacity} spots`
              : `${event._count.registrations} registered`}
          </span>
        </div>

        <Link
          href={`/events/${event.id}`}
          className="ec-btn ec-btn-primary w-full text-sm"
        >
          View Details
        </Link>
      </div>
    </article>
  );
}
