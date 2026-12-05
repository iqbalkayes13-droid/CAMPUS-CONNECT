"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AlertCircleIcon } from "@/components/Icons";
import { csrfFetch } from "@/lib/http/csrfClient";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const nextFieldErrors: Record<string, string> = {};
    if (!email.trim() || !email.includes("@")) {
      nextFieldErrors.email = "Please enter a valid email address";
    }
    if (!password) {
      nextFieldErrors.password = "Password is required";
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError("Please fix the highlighted fields below.");
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await csrfFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = (await res.json()) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      };
      if (!res.ok) {
        setError(data.error ?? "Unable to log in");
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        return;
      }

      router.push("/profile");
      router.refresh();
    } catch {
      setError("Network error while logging in");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <div className="ec-card p-6 space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Log in to Campus Connect</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Don&apos;t have an account?{" "}
            <Link href="/signup" className="ec-link font-semibold inline-flex items-center min-h-[44px]">
              Sign up
            </Link>
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {error ? (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-lg p-3 flex items-start gap-2 text-sm font-medium"
              style={{
                border: "1px solid var(--danger)",
                color: "var(--danger)",
                backgroundColor: "var(--bg)",
              }}
            >
              <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <div>
            <label htmlFor="email" className="block text-sm font-semibold mb-1">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              aria-invalid={Boolean(fieldErrors.email)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="ec-input w-full"
            />
            {fieldErrors.email ? (
              <p
                className="mt-1 flex items-center gap-1.5 text-xs font-medium"
                style={{ color: "var(--danger)" }}
              >
                <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
                <span>{fieldErrors.email}</span>
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-semibold mb-1">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              aria-invalid={Boolean(fieldErrors.password)}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="ec-input w-full"
            />
            {fieldErrors.password ? (
              <p
                className="mt-1 flex items-center gap-1.5 text-xs font-medium"
                style={{ color: "var(--danger)" }}
              >
                <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
                <span>{fieldErrors.password}</span>
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="ec-btn ec-btn-primary w-full"
          >
            {submitting ? "Signing in..." : "Log in"}
          </button>
        </form>
      </div>
    </main>
  );
}
