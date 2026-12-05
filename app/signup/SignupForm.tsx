"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AlertCircleIcon } from "@/components/Icons";
import { csrfFetch } from "@/lib/http/csrfClient";

interface AcademicOption {
  id: string;
  code: string;
  name: string;
}

export default function SignupForm({
  universities,
  departments,
}: {
  universities: AcademicOption[];
  departments: AcademicOption[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [universityId, setUniversityId] = useState(universities[0]?.id ?? "");
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [degreeLevel, setDegreeLevel] = useState<"BACHELORS" | "MASTERS">("BACHELORS");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const localErrors: Record<string, string> = {};
    if (name.trim().length < 2) {
      localErrors.name = "Name must be at least 2 characters";
    }
    if (!email.trim() || !email.includes("@")) {
      localErrors.email = "Please enter a valid email address";
    }
    if (password.length < 10) {
      localErrors.password = "Password must be at least 10 characters";
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      setError("Please fix the highlighted fields below.");
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await csrfFetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          universityId,
          departmentId,
          degreeLevel,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!res.ok) {
        setError(data.error ?? "Unable to create account");
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        return;
      }

      router.push("/profile");
      router.refresh();
    } catch {
      setError("Network error while signing up");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {error ? (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-lg p-3 space-y-1 text-sm font-medium"
          style={{
            border: "1px solid var(--danger)",
            color: "var(--danger)",
            backgroundColor: "var(--bg)",
          }}
        >
          <div className="flex items-start gap-2">
            <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          {Object.keys(fieldErrors).length > 0 ? (
            <ul className="list-disc pl-6 text-xs space-y-0.5">
              {Object.entries(fieldErrors).map(([key, msg]) => (
                <li key={key}>{msg}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div>
        <label htmlFor="name" className="block text-sm font-semibold mb-1">
          Full Name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          minLength={2}
          maxLength={80}
          aria-invalid={Boolean(fieldErrors.name)}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="ec-input w-full"
        />
        {fieldErrors.name ? (
          <p
            className="mt-1 flex items-center gap-1.5 text-xs font-medium"
            style={{ color: "var(--danger)" }}
          >
            <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{fieldErrors.name}</span>
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="email" className="block text-sm font-semibold mb-1">
          University Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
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
          Password (min 10 characters)
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={10}
          maxLength={72}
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

      <div>
        <label htmlFor="universityId" className="block text-sm font-semibold mb-1">
          University
        </label>
        <select
          id="universityId"
          name="universityId"
          required
          value={universityId}
          onChange={(e) => setUniversityId(e.target.value)}
          className="ec-input w-full"
        >
          {universities.map((u) => (
            <option key={u.id} value={u.id}>
              {u.code} - {u.name}
            </option>
          ))}
        </select>
        {fieldErrors.universityId ? (
          <p
            className="mt-1 flex items-center gap-1.5 text-xs font-medium"
            style={{ color: "var(--danger)" }}
          >
            <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{fieldErrors.universityId}</span>
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="departmentId" className="block text-sm font-semibold mb-1">
          Department
        </label>
        <select
          id="departmentId"
          name="departmentId"
          required
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          className="ec-input w-full"
        >
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} - {d.name}
            </option>
          ))}
        </select>
        {fieldErrors.departmentId ? (
          <p
            className="mt-1 flex items-center gap-1.5 text-xs font-medium"
            style={{ color: "var(--danger)" }}
          >
            <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{fieldErrors.departmentId}</span>
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="degreeLevel" className="block text-sm font-semibold mb-1">
          Degree Level
        </label>
        <select
          id="degreeLevel"
          name="degreeLevel"
          required
          value={degreeLevel}
          onChange={(e) =>
            setDegreeLevel(e.target.value as "BACHELORS" | "MASTERS")
          }
          className="ec-input w-full"
        >
          <option value="BACHELORS">Bachelor&apos;s</option>
          <option value="MASTERS">Master&apos;s</option>
        </select>
        {fieldErrors.degreeLevel ? (
          <p
            className="mt-1 flex items-center gap-1.5 text-xs font-medium"
            style={{ color: "var(--danger)" }}
          >
            <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{fieldErrors.degreeLevel}</span>
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="ec-btn ec-btn-primary w-full"
      >
        {submitting ? "Creating account..." : "Create Account"}
      </button>
    </form>
  );
}
