"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AlertCircleIcon } from "@/components/Icons";
import { csrfFetch } from "@/lib/http/csrfClient";

export default function NewThreadForm({
  departmentCode,
}: {
  departmentCode: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !body.trim()) {
      setError("Title and message body are required.");
      return;
    }
    setSubmitting(true);

    try {
      const res = await csrfFetch(
        `/api/hub/departments/${encodeURIComponent(departmentCode)}/threads`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, body }),
        }
      );

      const data = (await res.json()) as {
        error?: string;
        thread?: { id: string };
      };
      if (!res.ok || !data.thread) {
        setError(data.error ?? "Failed to create thread");
        return;
      }

      setTitle("");
      setBody("");
      router.push(`/departments/${departmentCode}/threads/${data.thread.id}`);
      router.refresh();
    } catch {
      setError("Network error while creating thread");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="ec-card p-4 space-y-3">
      <h2 className="text-base font-bold">Start a New Thread</h2>

      {error ? (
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
          <span>{error}</span>
        </div>
      ) : null}

      <div>
        <label htmlFor="thread-title" className="block text-sm font-semibold mb-1">
          Title
        </label>
        <input
          id="thread-title"
          name="title"
          type="text"
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="ec-input w-full"
        />
      </div>

      <div>
        <label htmlFor="thread-body" className="block text-sm font-semibold mb-1">
          Message (plain text, max 2000 characters)
        </label>
        <textarea
          id="thread-body"
          name="body"
          required
          rows={3}
          maxLength={2000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="ec-input w-full"
        />
      </div>

      <button type="submit" disabled={submitting} className="ec-btn ec-btn-primary text-sm">
        {submitting ? "Posting..." : "Post Thread"}
      </button>
    </form>
  );
}
