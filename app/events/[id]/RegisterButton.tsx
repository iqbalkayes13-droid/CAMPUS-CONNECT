"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircleIcon, CheckCircleIcon } from "@/components/Icons";
import { csrfFetch } from "@/lib/http/csrfClient";

export default function RegisterButton({
  eventId,
  initialRegistered,
  initialCount,
  capacity,
  disabledReason,
}: {
  eventId: string;
  initialRegistered: boolean;
  initialCount: number;
  capacity: number | null;
  disabledReason: string | null;
}) {
  const router = useRouter();
  const [registered, setRegistered] = useState(initialRegistered);
  const [count, setCount] = useState(initialCount);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRegister() {
    setLoading(true);
    setError(null);
    try {
      const res = await csrfFetch(`/api/events/${eventId}/register`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        error?: string;
        registeredCount?: number;
      };
      if (!res.ok) {
        setError(data.error ?? "Unable to register");
        return;
      }
      setRegistered(true);
      if (typeof data.registeredCount === "number") {
        setCount(data.registeredCount);
      } else {
        setCount((c) => c + 1);
      }
      router.refresh();
    } catch {
      setError("Network error while registering");
    } finally {
      setLoading(false);
    }
  }

  async function handleUnregister() {
    setLoading(true);
    setError(null);
    try {
      const res = await csrfFetch(`/api/events/${eventId}/register`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to unregister");
        return;
      }
      setRegistered(false);
      setCount((c) => Math.max(0, c - 1));
      router.refresh();
    } catch {
      setError("Network error while unregistering");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium" style={{ color: "var(--muted)" }}>
        {capacity
          ? `${count} / ${capacity} spots filled`
          : `${count} registered (Unlimited capacity)`}
      </p>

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

      {disabledReason && !registered ? (
        <p
          className="rounded-lg px-3 py-2 text-sm font-semibold"
          style={{
            backgroundColor: "var(--bg)",
            color: "var(--muted)",
            border: "1px solid var(--border)",
          }}
        >
          {disabledReason}
        </p>
      ) : registered ? (
        <div className="space-y-2">
          <p
            className="inline-flex items-center gap-1.5 text-sm font-semibold"
            style={{ color: "var(--success)" }}
          >
            <CheckCircleIcon className="h-4 w-4" />
            <span>You are registered</span>
          </p>
          <button
            type="button"
            onClick={handleUnregister}
            disabled={loading}
            className="ec-btn ec-btn-outline w-full"
          >
            {loading ? "Updating..." : "Unregister"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleRegister}
          disabled={loading}
          className="ec-btn ec-btn-cta w-full text-base"
        >
          {loading ? "Registering..." : "Register"}
        </button>
      )}
    </div>
  );
}
