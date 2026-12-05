import { formatEventTypeLabel } from "@/lib/events/format";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  CodeIcon,
  FileEditIcon,
  GlobeIcon,
  MapPinIcon,
  MicIcon,
  ShieldIcon,
  TrophyIcon,
  WrenchIcon,
  XCircleIcon,
} from "./Icons";

export function EventTypeBadge({ eventType }: { eventType: string }) {
  let bgVar = "var(--badge-competition-bg)";
  let icon = <TrophyIcon className="h-3.5 w-3.5" />;

  switch (eventType) {
    case "SEMINAR":
      bgVar = "var(--badge-seminar-bg)";
      icon = <MicIcon className="h-3.5 w-3.5" />;
      break;
    case "WORKSHOP":
      bgVar = "var(--badge-workshop-bg)";
      icon = <WrenchIcon className="h-3.5 w-3.5" />;
      break;
    case "HACKATHON":
      bgVar = "var(--badge-hackathon-bg)";
      icon = <CodeIcon className="h-3.5 w-3.5" />;
      break;
    case "COMPETITION":
    default:
      bgVar = "var(--badge-competition-bg)";
      icon = <TrophyIcon className="h-3.5 w-3.5" />;
      break;
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
      style={{
        backgroundColor: bgVar,
        color: "var(--badge-text)",
        border: "1px solid var(--border)",
      }}
    >
      {icon}
      <span>{formatEventTypeLabel(eventType)}</span>
    </span>
  );
}

export function EventModeBadge({ mode }: { mode: string }) {
  const isOnline = mode === "ONLINE";
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium"
      style={{
        backgroundColor: "var(--bg)",
        color: "var(--text)",
        border: "1px solid var(--border)",
      }}
    >
      {isOnline ? (
        <GlobeIcon className="h-3.5 w-3.5" />
      ) : (
        <MapPinIcon className="h-3.5 w-3.5" />
      )}
      <span>{isOnline ? "Online" : "Offline"}</span>
    </span>
  );
}

export function EventStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "PUBLISHED":
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
          style={{
            color: "var(--success)",
            border: "1px solid var(--success)",
            backgroundColor: "var(--surface)",
          }}
        >
          <CheckCircleIcon className="h-3.5 w-3.5" />
          <span>Published</span>
        </span>
      );
    case "PENDING_APPROVAL":
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
          style={{
            color: "var(--warning)",
            border: "1px solid var(--warning)",
            backgroundColor: "var(--surface)",
          }}
        >
          <ClockIcon className="h-3.5 w-3.5" />
          <span>Pending Approval</span>
        </span>
      );
    case "REJECTED":
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
          style={{
            color: "var(--danger)",
            border: "1px solid var(--danger)",
            backgroundColor: "var(--surface)",
          }}
        >
          <AlertCircleIcon className="h-3.5 w-3.5" />
          <span>Rejected</span>
        </span>
      );
    case "CANCELLED":
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
          style={{
            color: "var(--muted)",
            border: "1px solid var(--border)",
            backgroundColor: "var(--surface)",
          }}
        >
          <XCircleIcon className="h-3.5 w-3.5" />
          <span>Cancelled</span>
        </span>
      );
    case "DRAFT":
    default:
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
          style={{
            color: "var(--muted)",
            border: "1px solid var(--border)",
            backgroundColor: "var(--surface)",
          }}
        >
          <FileEditIcon className="h-3.5 w-3.5" />
          <span>Draft</span>
        </span>
      );
  }
}

export function AcademicPill({
  label,
  large = false,
}: {
  label: string;
  large?: boolean;
}) {
  return (
    <span
      className={
        large
          ? "inline-flex items-center rounded-xl px-4 py-2 text-base font-bold"
          : "inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-semibold"
      }
      style={{
        backgroundColor: "var(--bg)",
        color: "var(--text)",
        border: large ? "1px solid var(--gold)" : "1px solid var(--border)",
      }}
    >
      {label}
    </span>
  );
}

export function AdminRoleBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold"
      style={{
        backgroundColor: "var(--primary)",
        color: "var(--on-primary)",
      }}
    >
      <ShieldIcon className="h-3 w-3" />
      <span>Admin</span>
    </span>
  );
}
