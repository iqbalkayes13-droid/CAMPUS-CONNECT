"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AlertCircleIcon, CheckCircleIcon } from "@/components/Icons";
import { csrfFetch } from "@/lib/http/csrfClient";

interface AcademicOption {
  id: string;
  code: string;
  name: string;
}

export default function ProfileEditor({
  initialUser,
  universities,
  departments,
}: {
  initialUser: {
    name: string;
    email: string;
    role: string;
    universityId: string;
    departmentId: string;
    degreeLevel: "BACHELORS" | "MASTERS";
    badge: string;
  };
  universities: AcademicOption[];
  departments: AcademicOption[];
}) {
  const router = useRouter();
  const [name, setName] = useState(initialUser.name);
  const [universityId, setUniversityId] = useState(initialUser.universityId);
  const [departmentId, setDepartmentId] = useState(initialUser.departmentId);
  const [degreeLevel, setDegreeLevel] = useState<"BACHELORS" | "MASTERS">(
    initialUser.degreeLevel
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    if (name.trim().length < 2) {
      setError("Name must be at least 2 characters.");
      return;
    }

    setSaving(true);
    try {
      const res = await csrfFetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          universityId,
          departmentId,
          degreeLevel,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        user?: { badge: string };
      };
      if (!res.ok) {
        setError(data.error ?? "Failed to update profile");
        return;
      }

      setStatusMessage("Profile updated.");
      router.refresh();
    } catch {
      setError("Network error while saving profile");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await csrfFetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <form onSubmit={handleSave} noValidate className="space-y-4">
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

      {statusMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg p-3 flex items-start gap-2 text-sm font-medium"
          style={{
            border: "1px solid var(--success)",
            color: "var(--success)",
            backgroundColor: "var(--bg)",
          }}
        >
          <CheckCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{statusMessage}</span>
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
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="ec-input w-full"
        />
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
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button type="submit" disabled={saving} className="ec-btn ec-btn-primary">
          {saving ? "Saving..." : "Save Profile"}
        </button>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="ec-btn ec-btn-outline"
        >
          {loggingOut ? "Logging out..." : "Log out"}
        </button>
      </div>
    </form>
  );
}
