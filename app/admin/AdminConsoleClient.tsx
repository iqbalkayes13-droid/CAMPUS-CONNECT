"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AcademicPill, EventStatusBadge, EventTypeBadge } from "@/components/Badges";
import { AlertCircleIcon, CheckCircleIcon, XCircleIcon } from "@/components/Icons";
import Modal from "@/components/Modal";
import { EmptyState } from "@/components/States";
import { csrfFetch } from "@/lib/http/csrfClient";

interface QueueEventItem {
  id: string;
  title: string;
  eventType: string;
  mode: string;
  submittedAt: string | null;
  createdAt: string;
  organizerName: string;
  organizerEmail: string;
  universityCode: string;
  departmentCode: string;
}

interface AllEventItem {
  id: string;
  title: string;
  status: string;
  eventType: string;
  organizerName: string;
  universityCode: string;
  departmentCode: string;
  registrationsCount: number;
}

interface UserItem {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  badge: string;
}

interface MessageModerationItem {
  id: string;
  departmentCode: string;
  authorName: string;
  body: string;
  status: string;
  hiddenReason: string | null;
  reportCount: number;
}

interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: string;
  createdAt: string;
  actorEmail: string | null;
}

type ConfirmAction =
  | { kind: "DELETE_EVENT"; id: string; label: string }
  | { kind: "CANCEL_EVENT"; id: string; label: string }
  | { kind: "SUSPEND_USER"; id: string; label: string; nextStatus: "ACTIVE" | "SUSPENDED" }
  | { kind: "DELETE_MESSAGE"; id: string; label: string };

type AdminSection = "queue" | "events" | "users" | "messages" | "audit";

export default function AdminConsoleClient({
  currentAdminId,
  counts,
  pendingQueue,
  allEvents,
  users,
  flaggedMessages,
  auditLogs,
}: {
  currentAdminId: string;
  counts: Record<string, number>;
  pendingQueue: QueueEventItem[];
  allEvents: AllEventItem[];
  users: UserItem[];
  flaggedMessages: MessageModerationItem[];
  auditLogs: AuditLogItem[];
}) {
  const router = useRouter();
  const [section, setSection] = useState<AdminSection>("queue");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<{ id: string; title: string } | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const [hideMsgTarget, setHideMsgTarget] = useState<{ id: string; author: string } | null>(null);
  const [hideMsgReason, setHideMsgReason] = useState("");

  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  async function moderateEvent(
    eventId: string,
    action: "APPROVE" | "REJECT" | "CANCEL",
    reason?: string
  ) {
    setBusyId(eventId);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await csrfFetch(`/api/events/${eventId}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reason ? { action, reason } : { action }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to update event");
        return;
      }
      setRejectTarget(null);
      setRejectReason("");
      setConfirmAction(null);
      setStatusMsg(`Event updated (${action}).`);
      router.refresh();
    } catch {
      setError("Network error while moderating event");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteEvent(eventId: string) {
    setBusyId(eventId);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await csrfFetch(`/api/events/${eventId}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to delete event");
        return;
      }
      setConfirmAction(null);
      setStatusMsg("Event deleted.");
      router.refresh();
    } catch {
      setError("Network error while deleting event");
    } finally {
      setBusyId(null);
    }
  }

  async function changeUserRole(userId: string, role: string) {
    setBusyId(userId);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await csrfFetch(`/api/admin/users/${userId}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to update role");
        return;
      }
      setStatusMsg(`Updated user role to ${role}.`);
      router.refresh();
    } catch {
      setError("Network error while updating role");
    } finally {
      setBusyId(null);
    }
  }

  async function changeUserStatus(userId: string, status: "ACTIVE" | "SUSPENDED") {
    setBusyId(userId);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await csrfFetch(`/api/admin/users/${userId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to update status");
        return;
      }
      setConfirmAction(null);
      setStatusMsg(`Updated account status to ${status}.`);
      router.refresh();
    } catch {
      setError("Network error while updating status");
    } finally {
      setBusyId(null);
    }
  }

  async function moderateMessage(
    messageId: string,
    action: "HIDE" | "UNHIDE" | "DELETE",
    reason?: string
  ) {
    setBusyId(messageId);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await csrfFetch(`/api/hub/messages/${messageId}/moderate`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reason ? { action, reason } : { action }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to moderate message");
        return;
      }
      setHideMsgTarget(null);
      setHideMsgReason("");
      setConfirmAction(null);
      setStatusMsg(`Message updated (${action}).`);
      router.refresh();
    } catch {
      setError("Network error while moderating message");
    } finally {
      setBusyId(null);
    }
  }

  async function executeConfirmedAction() {
    if (!confirmAction) return;
    switch (confirmAction.kind) {
      case "DELETE_EVENT":
        await deleteEvent(confirmAction.id);
        break;
      case "CANCEL_EVENT":
        await moderateEvent(confirmAction.id, "CANCEL");
        break;
      case "SUSPEND_USER":
        await changeUserStatus(confirmAction.id, confirmAction.nextStatus);
        break;
      case "DELETE_MESSAGE":
        await moderateMessage(confirmAction.id, "DELETE");
        break;
    }
  }

  const navItems: Array<{ id: AdminSection; label: string; count?: number }> = [
    { id: "queue", label: "Moderation Queue", count: pendingQueue.length },
    { id: "events", label: "All Events", count: allEvents.length },
    { id: "users", label: "Users", count: users.length },
    { id: "messages", label: "Messages", count: flaggedMessages.length },
    { id: "audit", label: "Audit Logs", count: auditLogs.length },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* AdminShell --primary sidebar */}
      <aside className="lg:col-span-3">
        <div
          className="rounded-xl p-4 space-y-4"
          style={{
            backgroundColor: "var(--primary)",
            color: "var(--on-primary)",
            border: "1px solid var(--gold)",
          }}
        >
          <div>
            <p className="text-xs uppercase tracking-wider font-semibold opacity-85">
              AdminShell
            </p>
            <h2 className="text-lg font-bold">Moderation &amp; Controls</h2>
          </div>

          <nav aria-label="Admin sections" className="flex flex-wrap lg:flex-col gap-2">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setSection(item.id)}
                  className="ec-btn justify-between text-sm lg:w-full"
                  style={{
                    backgroundColor: active ? "var(--on-primary)" : "transparent",
                    color: active ? "var(--primary)" : "var(--on-primary)",
                    border: active
                      ? "1px solid var(--gold)"
                      : "1px solid rgba(255,255,255,0.22)",
                  }}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined ? <span>({item.count})</span> : null}
                </button>
              );
            })}
          </nav>

          <div className="pt-2 border-t" style={{ borderColor: "var(--gold)" }}>
            <Link
              href="/events/new"
              className="ec-btn w-full text-sm"
              style={{
                backgroundColor: "var(--surface)",
                color: "var(--text)",
                border: "1px solid var(--gold)",
              }}
            >
              + Create &amp; Publish Event
            </Link>
          </div>
        </div>
      </aside>

      <div className="lg:col-span-9 space-y-6 min-w-0">
        {error ? (
          <div
            role="alert"
            aria-live="polite"
            className="ec-card p-3 flex items-start gap-2 text-sm font-medium"
            style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
          >
            <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {statusMsg ? (
          <div
            role="status"
            aria-live="polite"
            className="ec-card p-3 flex items-start gap-2 text-sm font-medium"
            style={{ borderColor: "var(--success)", color: "var(--success)" }}
          >
            <CheckCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        ) : null}

        <section
          aria-label="Event status counts"
          className="grid grid-cols-2 sm:grid-cols-5 gap-3"
        >
          {(["PENDING_APPROVAL", "PUBLISHED", "REJECTED", "DRAFT", "CANCELLED"] as const).map(
            (st) => (
              <div key={st} className="ec-card p-3 text-center space-y-1">
                <p className="text-2xl font-bold">{counts[st] ?? 0}</p>
                <p className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                  {st.replace("_", " ")}
                </p>
              </div>
            )
          )}
        </section>

        {section === "queue" ? (
          <section aria-label="Moderation queue" className="space-y-4">
            <h2 className="text-xl font-bold">
              Moderation Queue ({pendingQueue.length}, oldest first)
            </h2>

            {pendingQueue.length === 0 ? (
              <EmptyState
                title="Moderation queue is clear"
                description="All submitted events have been reviewed."
              />
            ) : (
              <>
                {/* Desktop table (lg+) */}
                <div className="hidden lg:block ec-card overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead style={{ borderBottom: "1px solid var(--border)" }}>
                      <tr>
                        <th className="p-3 font-bold">Event</th>
                        <th className="p-3 font-bold">Organizer</th>
                        <th className="p-3 font-bold">Submitted</th>
                        <th className="p-3 font-bold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingQueue.map((ev) => (
                        <tr
                          key={ev.id}
                          style={{ borderBottom: "1px solid var(--border)" }}
                        >
                          <td className="p-3 space-y-1">
                            <Link
                              href={`/events/${ev.id}`}
                              className="ec-link font-bold"
                            >
                              {ev.title}
                            </Link>
                            <div className="flex flex-wrap gap-1.5">
                              <EventTypeBadge eventType={ev.eventType} />
                              <AcademicPill
                                label={`${ev.universityCode}/${ev.departmentCode}`}
                              />
                            </div>
                          </td>
                          <td className="p-3">
                            <p className="font-medium">{ev.organizerName}</p>
                            <p className="text-xs" style={{ color: "var(--muted)" }}>
                              {ev.organizerEmail}
                            </p>
                          </td>
                          <td className="p-3 text-xs" style={{ color: "var(--muted)" }}>
                            {new Date(ev.submittedAt ?? ev.createdAt).toLocaleString()}
                          </td>
                          <td className="p-3">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                disabled={busyId === ev.id}
                                onClick={() => moderateEvent(ev.id, "APPROVE")}
                                className="ec-btn ec-btn-success text-xs"
                              >
                                <CheckCircleIcon className="h-4 w-4" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === ev.id}
                                onClick={() =>
                                  setRejectTarget({ id: ev.id, title: ev.title })
                                }
                                className="ec-btn ec-btn-danger text-xs"
                              >
                                <AlertCircleIcon className="h-4 w-4" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile & tablet cards (< lg) */}
                <div className="lg:hidden space-y-3">
                  {pendingQueue.map((ev) => (
                    <article key={ev.id} className="ec-card p-4 space-y-3">
                      <div className="flex flex-wrap gap-1.5">
                        <EventTypeBadge eventType={ev.eventType} />
                        <AcademicPill
                          label={`${ev.universityCode}/${ev.departmentCode}`}
                        />
                      </div>
                      <h3 className="text-base font-bold">
                        <Link href={`/events/${ev.id}`} className="ec-link">
                          {ev.title}
                        </Link>
                      </h3>
                      <p className="text-xs" style={{ color: "var(--muted)" }}>
                        {ev.organizerName} ({ev.organizerEmail}) • Submitted{" "}
                        {new Date(ev.submittedAt ?? ev.createdAt).toLocaleString()}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === ev.id}
                          onClick={() => moderateEvent(ev.id, "APPROVE")}
                          className="ec-btn ec-btn-success flex-1 text-sm"
                        >
                          <CheckCircleIcon className="h-4 w-4" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ev.id}
                          onClick={() =>
                            setRejectTarget({ id: ev.id, title: ev.title })
                          }
                          className="ec-btn ec-btn-danger flex-1 text-sm"
                        >
                          <AlertCircleIcon className="h-4 w-4" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        ) : null}

        {section === "events" ? (
          <section aria-label="All events management" className="space-y-3">
            <h2 className="text-xl font-bold">All Events ({allEvents.length})</h2>
            {allEvents.length === 0 ? (
              <EmptyState title="No events" description="No events exist yet." />
            ) : (
              <div className="space-y-3">
                {allEvents.map((ev) => (
                  <article
                    key={ev.id}
                    className="ec-card p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <EventStatusBadge status={ev.status} />
                        <EventTypeBadge eventType={ev.eventType} />
                        <AcademicPill label={`${ev.universityCode}/${ev.departmentCode}`} />
                      </div>
                      <h3 className="text-base font-bold">
                        <Link href={`/events/${ev.id}`} className="ec-link">
                          {ev.title}
                        </Link>
                      </h3>
                      <p className="text-xs" style={{ color: "var(--muted)" }}>
                        Organizer: {ev.organizerName} • {ev.registrationsCount} registrations
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {ev.status !== "CANCELLED" ? (
                        <button
                          type="button"
                          disabled={busyId === ev.id}
                          onClick={() =>
                            setConfirmAction({
                              kind: "CANCEL_EVENT",
                              id: ev.id,
                              label: ev.title,
                            })
                          }
                          className="ec-btn ec-btn-outline text-xs"
                        >
                          <XCircleIcon className="h-4 w-4" />
                          <span>Cancel</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busyId === ev.id}
                        onClick={() =>
                          setConfirmAction({
                            kind: "DELETE_EVENT",
                            id: ev.id,
                            label: ev.title,
                          })
                        }
                        className="ec-btn ec-btn-danger-outline text-xs"
                      >
                        <AlertCircleIcon className="h-4 w-4" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {section === "users" ? (
          <section aria-label="User management" className="space-y-3">
            <h2 className="text-xl font-bold">User Management ({users.length})</h2>
            <div className="space-y-3">
              {users.map((u) => {
                const isSelf = u.id === currentAdminId;
                const nextStatus = u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
                return (
                  <article
                    key={u.id}
                    className="ec-card p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="font-bold">
                        {u.name} ({u.email})
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <AcademicPill label={u.badge} />
                        <span style={{ color: "var(--muted)" }}>
                          Status:{" "}
                          <strong
                            style={{
                              color:
                                u.status === "SUSPENDED"
                                  ? "var(--danger)"
                                  : "var(--success)",
                            }}
                          >
                            {u.status}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor={`role-${u.id}`} className="sr-only">
                        Role for {u.email}
                      </label>
                      <select
                        id={`role-${u.id}`}
                        value={u.role}
                        disabled={busyId === u.id}
                        onChange={(e) => changeUserRole(u.id, e.target.value)}
                        className="ec-input text-sm"
                      >
                        <option value="STUDENT">STUDENT</option>
                        <option value="ORGANIZER">ORGANIZER</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>

                      <button
                        type="button"
                        disabled={isSelf || busyId === u.id}
                        onClick={() => {
                          if (nextStatus === "SUSPENDED") {
                            setConfirmAction({
                              kind: "SUSPEND_USER",
                              id: u.id,
                              label: u.email,
                              nextStatus: "SUSPENDED",
                            });
                          } else {
                            changeUserStatus(u.id, "ACTIVE");
                          }
                        }}
                        className={`ec-btn text-xs ${
                          u.status === "ACTIVE"
                            ? "ec-btn-danger-outline"
                            : "ec-btn-success"
                        }`}
                      >
                        {u.status === "ACTIVE" ? "Suspend" : "Unsuspend"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        {section === "messages" ? (
          <section aria-label="Message moderation" className="space-y-3">
            <h2 className="text-xl font-bold">
              Reported &amp; Hidden Messages ({flaggedMessages.length})
            </h2>
            {flaggedMessages.length === 0 ? (
              <EmptyState
                title="No reported or hidden messages"
                description="Department channels currently have no flagged messages."
              />
            ) : (
              <div className="space-y-3">
                {flaggedMessages.map((m) => (
                  <article key={m.id} className="ec-card p-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <AcademicPill label={m.departmentCode} />
                      <span className="font-semibold">{m.authorName}</span>
                      <span style={{ color: "var(--muted)" }}>
                        Status: {m.status} • Reports: {m.reportCount}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm">{m.body}</p>
                    {m.hiddenReason ? (
                      <p className="text-xs font-medium" style={{ color: "var(--danger)" }}>
                        Hidden reason: {m.hiddenReason}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {m.status === "VISIBLE" ? (
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() =>
                            setHideMsgTarget({ id: m.id, author: m.authorName })
                          }
                          className="ec-btn ec-btn-outline text-xs"
                        >
                          Hide with Reason
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() => moderateMessage(m.id, "UNHIDE")}
                          className="ec-btn ec-btn-success text-xs"
                        >
                          Restore
                        </button>
                      )}
                      {m.status !== "DELETED" ? (
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() =>
                            setConfirmAction({
                              kind: "DELETE_MESSAGE",
                              id: m.id,
                              label: `message by ${m.authorName}`,
                            })
                          }
                          className="ec-btn ec-btn-danger-outline text-xs"
                        >
                          <AlertCircleIcon className="h-4 w-4" />
                          <span>Delete</span>
                        </button>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {section === "audit" ? (
          <section aria-label="Audit logs" className="space-y-3">
            <h2 className="text-xl font-bold">
              Recent Audit Logs ({auditLogs.length})
            </h2>
            {auditLogs.length === 0 ? (
              <EmptyState title="No audit logs yet" description="Actions will appear here." />
            ) : (
              <div className="space-y-2">
                {auditLogs.map((log) => (
                  <article key={log.id} className="ec-card p-3 text-xs space-y-1">
                    <p className="font-bold">
                      {log.action} — {log.entityType} ({log.entityId})
                    </p>
                    <p style={{ color: "var(--muted)" }}>
                      Actor: {log.actorEmail ?? "System"} •{" "}
                      {new Date(log.createdAt).toLocaleString()}
                    </p>
                    <p className="break-all" style={{ color: "var(--muted)" }}>
                      Metadata: {log.metadata}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </div>

      {/* Reject Event Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        title={`Reject Event${rejectTarget ? `: ${rejectTarget.title}` : ""}`}
        onClose={() => {
          setRejectTarget(null);
          setRejectReason("");
        }}
      >
        <div className="space-y-4">
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            A rejection reason is required so the organizer can revise and resubmit.
          </p>
          <div>
            <label htmlFor="admin-reject-reason" className="block text-sm font-semibold mb-1">
              Rejection Reason
            </label>
            <textarea
              id="admin-reject-reason"
              rows={3}
              maxLength={500}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="ec-input w-full"
              placeholder="Explain what needs to be updated..."
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setRejectTarget(null);
                setRejectReason("");
              }}
              className="ec-btn ec-btn-outline"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!rejectTarget || !rejectReason.trim() || busyId === rejectTarget?.id}
              onClick={() =>
                rejectTarget &&
                moderateEvent(rejectTarget.id, "REJECT", rejectReason.trim())
              }
              className="ec-btn ec-btn-danger"
            >
              <AlertCircleIcon className="h-4 w-4" />
              <span>Reject Event</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Hide Message Modal */}
      <Modal
        open={Boolean(hideMsgTarget)}
        title="Hide Department Message"
        onClose={() => {
          setHideMsgTarget(null);
          setHideMsgReason("");
        }}
      >
        <div className="space-y-4">
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Provide a moderator reason to hide this message by{" "}
            {hideMsgTarget?.author ?? "user"}.
          </p>
          <div>
            <label htmlFor="admin-hide-reason" className="block text-sm font-semibold mb-1">
              Hide Reason (required)
            </label>
            <input
              id="admin-hide-reason"
              type="text"
              maxLength={300}
              value={hideMsgReason}
              onChange={(e) => setHideMsgReason(e.target.value)}
              className="ec-input w-full"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setHideMsgTarget(null);
                setHideMsgReason("");
              }}
              className="ec-btn ec-btn-outline"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!hideMsgTarget || !hideMsgReason.trim() || busyId === hideMsgTarget?.id}
              onClick={() =>
                hideMsgTarget &&
                moderateMessage(hideMsgTarget.id, "HIDE", hideMsgReason.trim())
              }
              className="ec-btn ec-btn-danger"
            >
              <span>Hide Message</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Destructive Action Confirmation Modal */}
      <Modal
        open={Boolean(confirmAction)}
        title="Confirm Action"
        onClose={() => setConfirmAction(null)}
      >
        <div className="space-y-4">
          <p className="text-sm">
            {confirmAction?.kind === "DELETE_EVENT"
              ? `Permanently delete event "${confirmAction.label}"?`
              : confirmAction?.kind === "CANCEL_EVENT"
              ? `Cancel event "${confirmAction.label}"? Registered attendees will no longer be able to sign up.`
              : confirmAction?.kind === "SUSPEND_USER"
              ? `Suspend user "${confirmAction.label}"? Their active sessions will be revoked immediately.`
              : confirmAction?.kind === "DELETE_MESSAGE"
              ? `Mark ${confirmAction.label} as deleted by moderator?`
              : ""}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="ec-btn ec-btn-outline"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!confirmAction || busyId === confirmAction?.id}
              onClick={executeConfirmedAction}
              className="ec-btn ec-btn-danger"
            >
              <AlertCircleIcon className="h-4 w-4" />
              <span>Confirm</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
