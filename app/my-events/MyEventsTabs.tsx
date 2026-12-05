"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AcademicPill,
  EventStatusBadge,
  EventTypeBadge,
} from "@/components/Badges";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  FileEditIcon,
  XCircleIcon,
} from "@/components/Icons";
import { EmptyState } from "@/components/States";

export interface MyEventSummary {
  id: string;
  title: string;
  status: string;
  eventType: string;
  universityCode: string;
  departmentCode: string;
  registrationsCount: number;
  rejectionReason: string | null;
  canEdit: boolean;
}

const TABS = [
  { key: "ALL", label: "All" },
  { key: "DRAFT", label: "Draft" },
  { key: "PENDING_APPROVAL", label: "Pending" },
  { key: "REJECTED", label: "Rejected" },
  { key: "PUBLISHED", label: "Published" },
  { key: "CANCELLED", label: "Cancelled" },
] as const;

function TabIcon({ tabKey }: { tabKey: string }) {
  switch (tabKey) {
    case "DRAFT":
      return <FileEditIcon className="h-4 w-4" />;
    case "PENDING_APPROVAL":
      return <ClockIcon className="h-4 w-4" />;
    case "REJECTED":
      return <AlertCircleIcon className="h-4 w-4" />;
    case "PUBLISHED":
      return <CheckCircleIcon className="h-4 w-4" />;
    case "CANCELLED":
      return <XCircleIcon className="h-4 w-4" />;
    default:
      return null;
  }
}

export default function MyEventsTabs({
  events,
}: {
  events: MyEventSummary[];
}) {
  const [activeTab, setActiveTab] = useState<string>("ALL");

  const filtered =
    activeTab === "ALL"
      ? events
      : events.filter((ev) => ev.status === activeTab);

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Filter my events by status"
        className="flex flex-wrap gap-2"
      >
        {TABS.map((tab) => {
          const count =
            tab.key === "ALL"
              ? events.length
              : events.filter((e) => e.status === tab.key).length;
          const selected = activeTab === tab.key;

          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.key)}
              className={`ec-btn text-sm ${
                selected ? "ec-btn-primary" : "ec-btn-outline"
              }`}
            >
              <TabIcon tabKey={tab.key} />
              <span>
                {tab.label} ({count})
              </span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No events in this status"
          description={
            activeTab === "ALL"
              ? "Create your first event to submit it for approval."
              : "No events currently match this status tab."
          }
          action={
            <Link href="/events/new" className="ec-btn ec-btn-primary">
              Create Event
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((ev) => {
            const isCancelled = ev.status === "CANCELLED";
            return (
              <article key={ev.id} className="ec-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <EventStatusBadge status={ev.status} />
                      <EventTypeBadge eventType={ev.eventType} />
                      <AcademicPill label={`${ev.universityCode} / ${ev.departmentCode}`} />
                      <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                        {ev.registrationsCount} registered
                      </span>
                    </div>
                    <h2
                      className={`text-lg font-bold ${
                        isCancelled ? "line-through" : ""
                      }`}
                    >
                      <Link href={`/events/${ev.id}`} className="hover:underline">
                        {ev.title}
                      </Link>
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/events/${ev.id}`} className="ec-btn ec-btn-outline text-sm">
                      View / Submit
                    </Link>
                    {ev.canEdit ? (
                      <Link
                        href={`/events/${ev.id}/edit`}
                        className="ec-btn ec-btn-primary text-sm"
                      >
                        Edit
                      </Link>
                    ) : null}
                  </div>
                </div>

                {ev.status === "REJECTED" && ev.rejectionReason ? (
                  <div
                    role="alert"
                    className="rounded-lg p-3 flex items-start gap-2 text-sm"
                    style={{
                      backgroundColor: "var(--bg)",
                      border: "1px solid var(--danger)",
                      color: "var(--danger)",
                    }}
                  >
                    <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-bold">Rejection Reason</p>
                      <p>{ev.rejectionReason}</p>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
