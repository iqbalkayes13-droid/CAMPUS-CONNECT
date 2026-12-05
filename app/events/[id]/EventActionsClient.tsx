"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircleIcon, CheckCircleIcon, XCircleIcon } from "@/components/Icons";
import Modal from "@/components/Modal";
import { csrfFetch } from "@/lib/http/csrfClient";

export default function EventActionsClient({
  eventId,
  status,
  isOwner,
  isAdmin,
}: {
  eventId: string;
  status: string;
  isOwner: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const canSubmit =
    (isOwner || isAdmin) && (status === "DRAFT" || status === "REJECTED");
  const canModerate = isAdmin && status === "PENDING_APPROVAL";
  const canCancel =
    (isAdmin && status !== "CANCELLED") ||
    (isOwner && status === "PUBLISHED");

  if (!canSubmit && !canModerate && !canCancel && !isAdmin) {
    return null;
  }

  async function runTransition(
    action: "SUBMIT" | "APPROVE" | "REJECT" | "CANCEL",
    reason?: string
  ) {
    setLoading(true);
    setError(null);
    try {
      const res = await csrfFetch(`/api/events/${eventId}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reason !== undefined ? { action, reason } : { action }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Action failed");
        return;
      }
      setRejectModalOpen(false);
      setRejectReason("");
      router.refresh();
    } catch {
      setError("Network error while updating event status");
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete() {
    setLoading(true);
    setError(null);
    try {
      const res = await csrfFetch(`/api/events/${eventId}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to delete event");
        return;
      }
      setDeleteModalOpen(false);
      router.push("/admin");
      router.refresh();
    } catch {
      setError("Network error while deleting event");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="ec-card p-5 space-y-3">
      <h2 className="text-lg font-bold">Event Actions</h2>

      {error ? (
        <div
          role="alert"
          aria-live="polite"
          className="flex items-start gap-2 text-sm font-medium"
          style={{ color: "var(--danger)" }}
        >
          <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {canSubmit ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => runTransition("SUBMIT")}
            className="ec-btn ec-btn-primary"
          >
            {status === "REJECTED" ? "Resubmit for Approval" : "Submit for Approval"}
          </button>
        ) : null}

        {canModerate ? (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={() => runTransition("APPROVE")}
              className="ec-btn ec-btn-success"
            >
              <CheckCircleIcon className="h-4 w-4" />
              <span>Approve</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => setRejectModalOpen(true)}
              className="ec-btn ec-btn-danger"
            >
              <AlertCircleIcon className="h-4 w-4" />
              <span>Reject</span>
            </button>
          </>
        ) : null}

        {canCancel ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => runTransition("CANCEL")}
            className="ec-btn ec-btn-outline"
          >
            <XCircleIcon className="h-4 w-4" />
            <span>Cancel Event</span>
          </button>
        ) : null}

        {isAdmin ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => setDeleteModalOpen(true)}
            className="ec-btn ec-btn-danger-outline"
          >
            <AlertCircleIcon className="h-4 w-4" />
            <span>Delete Event</span>
          </button>
        ) : null}
      </div>

      <Modal
        open={rejectModalOpen}
        title="Reject Event"
        onClose={() => setRejectModalOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Provide a clear reason so the organizer can fix and resubmit the event.
          </p>
          <div>
            <label htmlFor="modal-reject-reason" className="block text-sm font-semibold mb-1">
              Rejection Reason (required)
            </label>
            <textarea
              id="modal-reject-reason"
              rows={3}
              maxLength={500}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="ec-input w-full"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectModalOpen(false)}
              className="ec-btn ec-btn-outline"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={loading || !rejectReason.trim()}
              onClick={() => runTransition("REJECT", rejectReason)}
              className="ec-btn ec-btn-danger"
            >
              <AlertCircleIcon className="h-4 w-4" />
              <span>Confirm Reject</span>
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={deleteModalOpen}
        title="Confirm Delete Event"
        onClose={() => setDeleteModalOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm">
            Are you sure you want to permanently delete this event? This action cannot be undone.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteModalOpen(false)}
              className="ec-btn ec-btn-outline"
            >
              Keep Event
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleDelete}
              className="ec-btn ec-btn-danger"
            >
              <AlertCircleIcon className="h-4 w-4" />
              <span>Delete Permanently</span>
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
