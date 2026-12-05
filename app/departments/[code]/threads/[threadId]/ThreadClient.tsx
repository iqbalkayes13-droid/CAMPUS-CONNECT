"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AcademicPill, AdminRoleBadge } from "@/components/Badges";
import { AlertCircleIcon, CheckCircleIcon } from "@/components/Icons";
import Modal from "@/components/Modal";
import type { SerializedHubMessage } from "@/lib/hub/queries";
import { csrfFetch } from "@/lib/http/csrfClient";

type HubMessageView = SerializedHubMessage & { hasReported: boolean };

function MessageCard({
  msg,
  isThreadStarter,
  isAdmin,
  canReport,
  isOwnMessage,
  onRefresh,
}: {
  msg: HubMessageView;
  isThreadStarter: boolean;
  isAdmin: boolean;
  canReport: boolean;
  isOwnMessage: boolean;
  onRefresh: () => void;
}) {
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reported, setReported] = useState(msg.hasReported);

  const [hideModalOpen, setHideModalOpen] = useState(false);
  const [hideReason, setHideReason] = useState("");
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submitReport(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await csrfFetch(`/api/hub/messages/${msg.id}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reportReason }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not report message");
        return;
      }
      setReported(true);
      setReportModalOpen(false);
      setReportReason("");
      setFeedback("Report submitted.");
      onRefresh();
    } catch {
      setError("Network error while reporting");
    } finally {
      setBusy(false);
    }
  }

  async function runModeration(
    action: "HIDE" | "UNHIDE" | "DELETE",
    reason?: string
  ) {
    setBusy(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await csrfFetch(`/api/hub/messages/${msg.id}/moderate`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reason ? { action, reason } : { action }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Moderation failed");
        return;
      }
      setHideModalOpen(false);
      setDeleteModalOpen(false);
      setHideReason("");
      onRefresh();
    } catch {
      setError("Network error during moderation");
    } finally {
      setBusy(false);
    }
  }

  const cardBg = isOwnMessage ? "var(--own-message-bg)" : "var(--surface)";

  return (
    <article
      className="rounded-xl p-4 space-y-3"
      style={{
        backgroundColor: cardBg,
        border: isThreadStarter ? "2px solid var(--gold)" : "1px solid var(--border)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold">{msg.author.name}</span>
          <AcademicPill label={msg.author.universityCode} />
          <AcademicPill label={msg.author.departmentCode} />
          {msg.author.isAdmin ? <AdminRoleBadge /> : null}
          {isOwnMessage ? (
            <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
              (You)
            </span>
          ) : null}
          {msg.status !== "VISIBLE" ? (
            <span
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-bold"
              style={{
                border: "1px solid var(--danger)",
                color: "var(--danger)",
              }}
            >
              <AlertCircleIcon className="h-3 w-3" />
              <span>{msg.status}</span>
            </span>
          ) : null}
        </div>
        <span className="text-xs" style={{ color: "var(--muted)" }}>
          {new Date(msg.createdAt).toLocaleString()}
        </span>
      </div>

      {isThreadStarter && msg.title ? (
        <h2 className="text-xl font-bold">{msg.title}</h2>
      ) : null}

      <p
        className={`whitespace-pre-wrap text-base ${msg.isRemoved ? "italic" : ""}`}
        style={{ color: msg.isRemoved ? "var(--muted)" : "var(--text)" }}
      >
        {msg.body}
      </p>

      {isAdmin && msg.hiddenReason ? (
        <p className="text-xs font-medium" style={{ color: "var(--danger)" }}>
          Moderator reason: {msg.hiddenReason} (Reports: {msg.reportCount})
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="flex items-center gap-1.5 text-xs font-medium"
          style={{ color: "var(--danger)" }}
        >
          <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}

      {feedback ? (
        <p
          role="status"
          className="flex items-center gap-1.5 text-xs font-medium"
          style={{ color: "var(--success)" }}
        >
          <CheckCircleIcon className="h-3.5 w-3.5 shrink-0" />
          <span>{feedback}</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
        {canReport && !reported && msg.status === "VISIBLE" ? (
          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="ec-btn ec-btn-outline !py-1.5 !px-3 text-xs"
          >
            Report
          </button>
        ) : reported ? (
          <span style={{ color: "var(--muted)" }}>Reported</span>
        ) : null}

        {isAdmin ? (
          <>
            {msg.status === "VISIBLE" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setHideModalOpen(true)}
                className="ec-btn ec-btn-outline !py-1.5 !px-3 text-xs"
              >
                Hide
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => runModeration("UNHIDE")}
                className="ec-btn ec-btn-success !py-1.5 !px-3 text-xs"
              >
                Restore
              </button>
            )}
            {msg.status !== "DELETED" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteModalOpen(true)}
                className="ec-btn ec-btn-danger-outline !py-1.5 !px-3 text-xs"
              >
                Delete
              </button>
            ) : null}
          </>
        ) : null}
      </div>

      <Modal
        open={reportModalOpen}
        title="Report Message"
        onClose={() => setReportModalOpen(false)}
      >
        <form onSubmit={submitReport} className="space-y-4">
          <div>
            <label htmlFor={`report-${msg.id}`} className="block text-sm font-semibold mb-1">
              Report Reason (max 300 characters)
            </label>
            <input
              id={`report-${msg.id}`}
              type="text"
              required
              maxLength={300}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="ec-input w-full"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportModalOpen(false)}
              className="ec-btn ec-btn-outline"
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className="ec-btn ec-btn-primary">
              Submit Report
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={hideModalOpen}
        title="Hide Message"
        onClose={() => setHideModalOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor={`hide-${msg.id}`} className="block text-sm font-semibold mb-1">
              Hide Reason (required)
            </label>
            <input
              id={`hide-${msg.id}`}
              type="text"
              maxLength={300}
              value={hideReason}
              onChange={(e) => setHideReason(e.target.value)}
              className="ec-input w-full"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setHideModalOpen(false)}
              className="ec-btn ec-btn-outline"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !hideReason.trim()}
              onClick={() => runModeration("HIDE", hideReason)}
              className="ec-btn ec-btn-danger"
            >
              Confirm Hide
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={deleteModalOpen}
        title="Confirm Delete Message"
        onClose={() => setDeleteModalOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm">
            Mark this message as deleted by moderator? Non-admins will only see &quot;Removed by moderator&quot;.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteModalOpen(false)}
              className="ec-btn ec-btn-outline"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runModeration("DELETE", "Deleted by moderator")}
              className="ec-btn ec-btn-danger"
            >
              Delete Message
            </button>
          </div>
        </div>
      </Modal>
    </article>
  );
}

export default function ThreadClient({
  thread,
  replies,
  canPost,
  canReport,
  isAdmin,
  userDepartmentCode,
  currentUserId,
}: {
  thread: HubMessageView;
  replies: HubMessageView[];
  canPost: boolean;
  canReport: boolean;
  isAdmin: boolean;
  userDepartmentCode: string;
  currentUserId?: string;
}) {
  const router = useRouter();
  const [replyBody, setReplyBody] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleReply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setReplyError(null);
    if (!replyBody.trim()) {
      setReplyError("Reply body is required.");
      return;
    }
    setSubmitting(true);

    try {
      const res = await csrfFetch(`/api/hub/threads/${thread.id}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: replyBody }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setReplyError(data.error ?? "Failed to post reply");
        return;
      }

      setReplyBody("");
      router.refresh();
    } catch {
      setReplyError("Network error while posting reply");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <MessageCard
        msg={thread}
        isThreadStarter
        isAdmin={isAdmin}
        canReport={canReport}
        isOwnMessage={Boolean(currentUserId && thread.author.id === currentUserId)}
        onRefresh={() => router.refresh()}
      />

      <section aria-label="Replies" className="space-y-3">
        <h3 className="text-lg font-bold">Replies ({replies.length})</h3>
        {replies.length === 0 ? (
          <p className="ec-card p-4 text-sm" style={{ color: "var(--muted)" }}>
            No replies yet.
          </p>
        ) : (
          <div className="space-y-3">
            {replies.map((reply) => (
              <MessageCard
                key={reply.id}
                msg={reply}
                isThreadStarter={false}
                isAdmin={isAdmin}
                canReport={canReport}
                isOwnMessage={Boolean(
                  currentUserId && reply.author.id === currentUserId
                )}
                onRefresh={() => router.refresh()}
              />
            ))}
          </div>
        )}
      </section>

      {canPost && thread.status !== "DELETED" ? (
        <form onSubmit={handleReply} noValidate className="ec-card p-4 space-y-3">
          <h3 className="text-base font-bold">Write a Reply</h3>
          {replyError ? (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-lg p-2.5 flex items-start gap-2 text-xs font-medium"
              style={{
                backgroundColor: "var(--bg)",
                border: "1px solid var(--danger)",
                color: "var(--danger)",
              }}
            >
              <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{replyError}</span>
            </div>
          ) : null}
          <div>
            <label htmlFor="reply-body" className="block text-sm font-semibold mb-1">
              Reply (plain text, max 2000 characters)
            </label>
            <textarea
              id="reply-body"
              rows={3}
              required
              maxLength={2000}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              className="ec-input w-full"
            />
          </div>
          <button type="submit" disabled={submitting} className="ec-btn ec-btn-primary text-sm">
            {submitting ? "Posting..." : "Post Reply"}
          </button>
        </form>
      ) : (
        <p className="ec-card p-4 text-sm" style={{ color: "var(--muted)" }}>
          Read-only view: only members of this department (you belong to{" "}
          {userDepartmentCode}) or admins can reply.
        </p>
      )}
    </div>
  );
}
