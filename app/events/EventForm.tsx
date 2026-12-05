"use client";

import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { AlertCircleIcon } from "@/components/Icons";
import {
  EVENT_MODES,
  EVENT_TYPES,
  eventInputSchema,
} from "@/lib/events/validation";
import { formatEventTypeLabel } from "@/lib/events/format";
import { csrfFetch } from "@/lib/http/csrfClient";

interface AcademicOption {
  id: string;
  code: string;
  name: string;
}

export interface EventFormInitialValues {
  id?: string;
  title: string;
  description: string;
  guidelines: string;
  eligibility: string;
  eventType: (typeof EVENT_TYPES)[number];
  mode: (typeof EVENT_MODES)[number];
  venue: string;
  onlineLink: string;
  departmentId: string;
  hostUniversityId: string;
  registrationFee: string;
  prizePool: string;
  capacity: string;
  registrationUrl: string;
  rulebookUrl: string;
  rulebookFileId: string | null;
  rulebookFileName: string | null;
  registrationDeadline: string;
  eventStart: string;
  eventEnd: string;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      className="mt-1 flex items-center gap-1.5 text-xs font-medium"
      style={{ color: "var(--danger)" }}
    >
      <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

export default function EventForm({
  modeKind,
  initialValues,
  universities,
  departments,
}: {
  modeKind: "create" | "edit";
  initialValues: EventFormInitialValues;
  universities: AcademicOption[];
  departments: AcademicOption[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialValues.title);
  const [description, setDescription] = useState(initialValues.description);
  const [guidelines, setGuidelines] = useState(initialValues.guidelines);
  const [eligibility, setEligibility] = useState(initialValues.eligibility);
  const [eventType, setEventType] = useState(initialValues.eventType);
  const [eventMode, setEventMode] = useState(initialValues.mode);
  const [venue, setVenue] = useState(initialValues.venue);
  const [onlineLink, setOnlineLink] = useState(initialValues.onlineLink);
  const [departmentId, setDepartmentId] = useState(initialValues.departmentId);
  const [hostUniversityId, setHostUniversityId] = useState(
    initialValues.hostUniversityId
  );
  const [registrationFee, setRegistrationFee] = useState(
    initialValues.registrationFee
  );
  const [prizePool, setPrizePool] = useState(initialValues.prizePool);
  const [capacity, setCapacity] = useState(initialValues.capacity);
  const [registrationUrl, setRegistrationUrl] = useState(
    initialValues.registrationUrl
  );
  const [rulebookUrl, setRulebookUrl] = useState(initialValues.rulebookUrl);
  const [rulebookFileId, setRulebookFileId] = useState<string | null>(
    initialValues.rulebookFileId
  );
  const [rulebookFileName, setRulebookFileName] = useState<string | null>(
    initialValues.rulebookFileName
  );
  const [registrationDeadline, setRegistrationDeadline] = useState(
    initialValues.registrationDeadline
  );
  const [eventStart, setEventStart] = useState(initialValues.eventStart);
  const [eventEnd, setEventEnd] = useState(initialValues.eventEnd);

  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handlePdfUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setFormError(null);
    setFieldErrors((prev) => {
      const copy = { ...prev };
      delete copy.rulebookFileId;
      return copy;
    });

    if (file.size > 5 * 1024 * 1024) {
      setFieldErrors((prev) => ({
        ...prev,
        rulebookFileId: "PDF file exceeds the 5 MB limit",
      }));
      return;
    }

    if (file.type && file.type !== "application/pdf") {
      setFieldErrors((prev) => ({
        ...prev,
        rulebookFileId: "Only PDF files are allowed",
      }));
      return;
    }

    setUploadingPdf(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await csrfFetch("/api/files", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as {
        error?: string;
        file?: { id: string; originalName: string };
      };
      if (!res.ok || !data.file) {
        setFieldErrors((prev) => ({
          ...prev,
          rulebookFileId: data.error ?? "PDF upload failed",
        }));
        return;
      }

      setRulebookFileId(data.file.id);
      setRulebookFileName(data.file.originalName);
    } catch {
      setFieldErrors((prev) => ({
        ...prev,
        rulebookFileId: "Network error during PDF upload",
      }));
    } finally {
      setUploadingPdf(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const payload = {
      title,
      description,
      guidelines,
      eligibility,
      eventType,
      mode: eventMode,
      venue: eventMode === "OFFLINE" ? venue : null,
      onlineLink: eventMode === "ONLINE" ? onlineLink : null,
      departmentId,
      hostUniversityId,
      registrationFee: registrationFee === "" ? 0 : Number(registrationFee),
      prizePool: prizePool === "" ? 0 : Number(prizePool),
      capacity: capacity.trim() === "" ? null : Number(capacity),
      registrationUrl: registrationUrl.trim() || null,
      rulebookUrl: rulebookUrl.trim() || null,
      rulebookFileId,
      registrationDeadline: registrationDeadline
        ? new Date(registrationDeadline).toISOString()
        : "",
      eventStart: eventStart ? new Date(eventStart).toISOString() : "",
      eventEnd: eventEnd ? new Date(eventEnd).toISOString() : "",
    };

    const clientCheck = eventInputSchema.safeParse(payload);
    if (!clientCheck.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of clientCheck.error.issues) {
        const key = issue.path.length > 0 ? String(issue.path[0]) : "_form";
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setFormError("Please fix the highlighted fields below.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        modeKind === "create"
          ? "/api/events"
          : `/api/events/${initialValues.id}`;
      const method = modeKind === "create" ? "POST" : "PATCH";

      const res = await csrfFetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        error?: string;
        fieldErrors?: Record<string, string>;
        event?: { id: string };
      };

      if (!res.ok || !data.event) {
        setFormError(data.error ?? "Failed to save event");
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        return;
      }

      router.push(`/events/${data.event.id}`);
      router.refresh();
    } catch {
      setFormError("Network error while saving event");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="ec-card p-6 space-y-5">
      {formError ? (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-lg p-3 flex items-start gap-2 text-sm font-medium"
          style={{
            backgroundColor: "var(--bg)",
            border: "1px solid var(--danger)",
            color: "var(--danger)",
          }}
        >
          <AlertCircleIcon className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{formError}</span>
        </div>
      ) : null}

      <div>
        <label htmlFor="title" className="block text-sm font-semibold mb-1">
          Event Title
        </label>
        <input
          id="title"
          name="title"
          type="text"
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="ec-input w-full"
        />
        <FieldError message={fieldErrors.title} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="hostUniversityId" className="block text-sm font-semibold mb-1">
            Host University
          </label>
          <select
            id="hostUniversityId"
            name="hostUniversityId"
            value={hostUniversityId}
            onChange={(e) => setHostUniversityId(e.target.value)}
            className="ec-input w-full"
          >
            {universities.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} - {u.name}
              </option>
            ))}
          </select>
          <FieldError message={fieldErrors.hostUniversityId} />
        </div>

        <div>
          <label htmlFor="departmentId" className="block text-sm font-semibold mb-1">
            Department
          </label>
          <select
            id="departmentId"
            name="departmentId"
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
          <FieldError message={fieldErrors.departmentId} />
        </div>

        <div>
          <label htmlFor="eventType" className="block text-sm font-semibold mb-1">
            Event Type
          </label>
          <select
            id="eventType"
            name="eventType"
            value={eventType}
            onChange={(e) =>
              setEventType(e.target.value as (typeof EVENT_TYPES)[number])
            }
            className="ec-input w-full"
          >
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {formatEventTypeLabel(t)}
              </option>
            ))}
          </select>
          <FieldError message={fieldErrors.eventType} />
        </div>

        <div>
          <label htmlFor="mode" className="block text-sm font-semibold mb-1">
            Mode
          </label>
          <select
            id="mode"
            name="mode"
            value={eventMode}
            onChange={(e) =>
              setEventMode(e.target.value as (typeof EVENT_MODES)[number])
            }
            className="ec-input w-full"
          >
            <option value="OFFLINE">Offline (In-Person)</option>
            <option value="ONLINE">Online</option>
          </select>
          <FieldError message={fieldErrors.mode} />
        </div>
      </div>

      {eventMode === "OFFLINE" ? (
        <div>
          <label htmlFor="venue" className="block text-sm font-semibold mb-1">
            Venue
          </label>
          <input
            id="venue"
            name="venue"
            type="text"
            required
            maxLength={300}
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder="Auditorium, Building B, Room 302"
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.venue} />
        </div>
      ) : (
        <div>
          <label htmlFor="onlineLink" className="block text-sm font-semibold mb-1">
            Online Event Link
          </label>
          <input
            id="onlineLink"
            name="onlineLink"
            type="url"
            required
            value={onlineLink}
            onChange={(e) => setOnlineLink(e.target.value)}
            placeholder="https://meet.example.com/session"
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.onlineLink} />
        </div>
      )}

      <div>
        <label htmlFor="description" className="block text-sm font-semibold mb-1">
          Description
        </label>
        <textarea
          id="description"
          name="description"
          required
          rows={4}
          maxLength={5000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="ec-input w-full"
        />
        <FieldError message={fieldErrors.description} />
      </div>

      <div>
        <label htmlFor="guidelines" className="block text-sm font-semibold mb-1">
          Guidelines
        </label>
        <textarea
          id="guidelines"
          name="guidelines"
          required
          rows={3}
          maxLength={5000}
          value={guidelines}
          onChange={(e) => setGuidelines(e.target.value)}
          className="ec-input w-full"
        />
        <FieldError message={fieldErrors.guidelines} />
      </div>

      <div>
        <label htmlFor="eligibility" className="block text-sm font-semibold mb-1">
          Eligibility
        </label>
        <input
          id="eligibility"
          name="eligibility"
          type="text"
          required
          maxLength={500}
          value={eligibility}
          onChange={(e) => setEligibility(e.target.value)}
          className="ec-input w-full"
        />
        <FieldError message={fieldErrors.eligibility} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label htmlFor="registrationFee" className="block text-sm font-semibold mb-1">
            Registration Fee (BDT)
          </label>
          <input
            id="registrationFee"
            name="registrationFee"
            type="number"
            min={0}
            required
            value={registrationFee}
            onChange={(e) => setRegistrationFee(e.target.value)}
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.registrationFee} />
        </div>

        <div>
          <label htmlFor="prizePool" className="block text-sm font-semibold mb-1">
            Prize Pool (BDT)
          </label>
          <input
            id="prizePool"
            name="prizePool"
            type="number"
            min={0}
            required
            value={prizePool}
            onChange={(e) => setPrizePool(e.target.value)}
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.prizePool} />
        </div>

        <div>
          <label htmlFor="capacity" className="block text-sm font-semibold mb-1">
            Capacity (blank = unlimited)
          </label>
          <input
            id="capacity"
            name="capacity"
            type="number"
            min={1}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.capacity} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label
            htmlFor="registrationDeadline"
            className="block text-sm font-semibold mb-1"
          >
            Registration Deadline
          </label>
          <input
            id="registrationDeadline"
            name="registrationDeadline"
            type="datetime-local"
            required
            value={registrationDeadline}
            onChange={(e) => setRegistrationDeadline(e.target.value)}
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.registrationDeadline} />
        </div>

        <div>
          <label htmlFor="eventStart" className="block text-sm font-semibold mb-1">
            Event Start
          </label>
          <input
            id="eventStart"
            name="eventStart"
            type="datetime-local"
            required
            value={eventStart}
            onChange={(e) => setEventStart(e.target.value)}
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.eventStart} />
        </div>

        <div>
          <label htmlFor="eventEnd" className="block text-sm font-semibold mb-1">
            Event End
          </label>
          <input
            id="eventEnd"
            name="eventEnd"
            type="datetime-local"
            required
            value={eventEnd}
            onChange={(e) => setEventEnd(e.target.value)}
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.eventEnd} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="registrationUrl" className="block text-sm font-semibold mb-1">
            Fallback Registration URL (optional)
          </label>
          <input
            id="registrationUrl"
            name="registrationUrl"
            type="url"
            value={registrationUrl}
            onChange={(e) => setRegistrationUrl(e.target.value)}
            placeholder="https://example.com/register"
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.registrationUrl} />
        </div>

        <div>
          <label htmlFor="rulebookUrl" className="block text-sm font-semibold mb-1">
            Rulebook URL (optional)
          </label>
          <input
            id="rulebookUrl"
            name="rulebookUrl"
            type="url"
            value={rulebookUrl}
            onChange={(e) => setRulebookUrl(e.target.value)}
            placeholder="https://example.com/rulebook.pdf"
            className="ec-input w-full"
          />
          <FieldError message={fieldErrors.rulebookUrl} />
        </div>
      </div>

      <div
        className="rounded-lg p-4 space-y-2"
        style={{ backgroundColor: "var(--bg)", border: "1px solid var(--border)" }}
      >
        <label htmlFor="rulebookPdf" className="block text-sm font-semibold">
          Or Upload Rulebook PDF (max 5 MB)
        </label>
        <input
          id="rulebookPdf"
          name="rulebookPdf"
          type="file"
          accept="application/pdf,.pdf"
          onChange={handlePdfUpload}
          disabled={uploadingPdf}
          className="block w-full text-sm min-h-[44px] py-2"
        />
        {uploadingPdf ? (
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Uploading and validating PDF...
          </p>
        ) : null}
        {rulebookFileId ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1">
            <span>Attached PDF: {rulebookFileName ?? rulebookFileId}</span>
            <button
              type="button"
              onClick={() => {
                setRulebookFileId(null);
                setRulebookFileName(null);
              }}
              className="ec-btn ec-btn-outline !py-1 !px-3 text-xs"
            >
              Remove PDF
            </button>
          </div>
        ) : null}
        <FieldError message={fieldErrors.rulebookFileId} />
      </div>

      <button
        type="submit"
        disabled={submitting || uploadingPdf}
        className="ec-btn ec-btn-primary"
      >
        {submitting
          ? "Saving..."
          : modeKind === "create"
          ? "Create Event"
          : "Save Changes"}
      </button>
    </form>
  );
}
