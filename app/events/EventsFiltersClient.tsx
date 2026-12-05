"use client";

import Link from "next/link";
import { useState } from "react";
import { FilterIcon, XIcon } from "@/components/Icons";
import Modal from "@/components/Modal";
import { formatEventTypeLabel } from "@/lib/events/format";
import type { EventFilterParams } from "@/lib/events/queries";
import { EVENT_MODES, EVENT_TYPES } from "@/lib/events/validation";

interface AcademicOption {
  id: string;
  code: string;
  name: string;
}

export interface ActiveFilterChip {
  key: string;
  label: string;
  removeHref: string;
}

function FilterFormFields({
  filters,
  universities,
  departments,
  idPrefix,
}: {
  filters: EventFilterParams;
  universities: AcademicOption[];
  departments: AcademicOption[];
  idPrefix: string;
}) {
  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={`${idPrefix}-q`} className="block text-sm font-semibold mb-1">
          Keyword
        </label>
        <input
          id={`${idPrefix}-q`}
          name="q"
          type="search"
          defaultValue={filters.q ?? ""}
          placeholder="Search title or description..."
          className="ec-input w-full"
        />
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-university`}
          className="block text-sm font-semibold mb-1"
        >
          University
        </label>
        <select
          id={`${idPrefix}-university`}
          name="university"
          defaultValue={filters.university ?? ""}
          className="ec-input w-full"
        >
          <option value="">All universities</option>
          {universities.map((u) => (
            <option key={u.id} value={u.code}>
              {u.code} - {u.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-department`}
          className="block text-sm font-semibold mb-1"
        >
          Department
        </label>
        <select
          id={`${idPrefix}-department`}
          name="department"
          defaultValue={filters.department ?? ""}
          className="ec-input w-full"
        >
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.code}>
              {d.code} - {d.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-eventType`}
          className="block text-sm font-semibold mb-1"
        >
          Event Type
        </label>
        <select
          id={`${idPrefix}-eventType`}
          name="eventType"
          defaultValue={filters.eventType ?? ""}
          className="ec-input w-full"
        >
          <option value="">All types</option>
          {EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {formatEventTypeLabel(t)}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-mode`}
          className="block text-sm font-semibold mb-1"
        >
          Mode
        </label>
        <select
          id={`${idPrefix}-mode`}
          name="mode"
          defaultValue={filters.mode ?? ""}
          className="ec-input w-full"
        >
          <option value="">All modes</option>
          {EVENT_MODES.map((m) => (
            <option key={m} value={m}>
              {m === "ONLINE" ? "Online" : "Offline"}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-fee`}
          className="block text-sm font-semibold mb-1"
        >
          Fee
        </label>
        <select
          id={`${idPrefix}-fee`}
          name="fee"
          defaultValue={filters.fee ?? ""}
          className="ec-input w-full"
        >
          <option value="">Any fee</option>
          <option value="free">Free</option>
          <option value="paid">Paid</option>
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
        <div>
          <label
            htmlFor={`${idPrefix}-dateFrom`}
            className="block text-sm font-semibold mb-1"
          >
            Start Date From
          </label>
          <input
            id={`${idPrefix}-dateFrom`}
            name="dateFrom"
            type="date"
            defaultValue={filters.dateFrom ?? ""}
            className="ec-input w-full"
          />
        </div>
        <div>
          <label
            htmlFor={`${idPrefix}-dateTo`}
            className="block text-sm font-semibold mb-1"
          >
            Start Date To
          </label>
          <input
            id={`${idPrefix}-dateTo`}
            name="dateTo"
            type="date"
            defaultValue={filters.dateTo ?? ""}
            className="ec-input w-full"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-minPrize`}
          className="block text-sm font-semibold mb-1"
        >
          Minimum Prize (BDT)
        </label>
        <input
          id={`${idPrefix}-minPrize`}
          name="minPrize"
          type="number"
          min={0}
          step={500}
          defaultValue={filters.minPrize ?? ""}
          placeholder="0"
          className="ec-input w-full"
        />
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-sort`}
          className="block text-sm font-semibold mb-1"
        >
          Sort By
        </label>
        <select
          id={`${idPrefix}-sort`}
          name="sort"
          defaultValue={filters.sort ?? "soonest"}
          className="ec-input w-full"
        >
          <option value="soonest">Soonest start</option>
          <option value="deadline">Deadline soon</option>
          <option value="prize">Prize high to low</option>
        </select>
      </div>

      <label className="flex items-center gap-3 min-h-[44px] text-sm font-semibold cursor-pointer">
        <input
          type="checkbox"
          name="deadlineSoon"
          value="true"
          defaultChecked={Boolean(filters.deadlineSoon)}
          className="h-5 w-5"
        />
        <span>Deadline within 7 days</span>
      </label>

      <div className="flex flex-wrap gap-2 pt-2">
        <button type="submit" className="ec-btn ec-btn-primary flex-1">
          Apply Filters
        </button>
        <Link href="/events" className="ec-btn ec-btn-outline">
          Reset
        </Link>
      </div>
    </div>
  );
}

export function MobileFilterTriggerAndSheet({
  filters,
  universities,
  departments,
  activeCount,
}: {
  filters: EventFilterParams;
  universities: AcademicOption[];
  departments: AcademicOption[];
  activeCount: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ec-btn ec-btn-outline w-full sm:w-auto"
      >
        <FilterIcon className="h-4 w-4" />
        <span>Filters{activeCount > 0 ? ` (${activeCount})` : ""}</span>
      </button>

      <Modal
        open={open}
        title="Filter Events"
        onClose={() => setOpen(false)}
        variant="bottom-sheet"
      >
        <form
          method="GET"
          action="/events"
          onSubmit={() => setOpen(false)}
        >
          <FilterFormFields
            filters={filters}
            universities={universities}
            departments={departments}
            idPrefix="sheet"
          />
        </form>
      </Modal>
    </div>
  );
}

export function DesktopFilterSidebar({
  filters,
  universities,
  departments,
}: {
  filters: EventFilterParams;
  universities: AcademicOption[];
  departments: AcademicOption[];
}) {
  return (
    <aside aria-label="Filter events" className="hidden lg:block lg:col-span-3">
      <div className="ec-card p-5 sticky top-20">
        <h2 className="text-lg font-bold mb-4">Filters</h2>
        <form method="GET" action="/events">
          <FilterFormFields
            filters={filters}
            universities={universities}
            departments={departments}
            idPrefix="sidebar"
          />
        </form>
      </div>
    </aside>
  );
}

export function ActiveFilterChips({ chips }: { chips: ActiveFilterChip[] }) {
  if (chips.length === 0) return null;

  return (
    <div aria-label="Active filters" className="flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <Link
          key={chip.key}
          href={chip.removeHref}
          aria-label={`Remove filter ${chip.label}`}
          className="inline-flex items-center gap-2 rounded-lg px-3 py-2 min-h-[44px] text-xs font-semibold"
          style={{
            backgroundColor: "var(--surface)",
            color: "var(--text)",
            border: "1px solid var(--gold)",
          }}
        >
          <span>{chip.label}</span>
          <XIcon className="h-3.5 w-3.5" />
        </Link>
      ))}
      <Link href="/events" className="ec-link text-xs font-semibold px-2 py-2 min-h-[44px] inline-flex items-center">
        Clear all
      </Link>
    </div>
  );
}
