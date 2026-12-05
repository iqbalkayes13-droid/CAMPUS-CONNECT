import Link from "next/link";
import { redirect } from "next/navigation";
import prisma from "@/lib/db";
import { ArrowLeftIcon } from "@/components/Icons";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { getDefaultEventDates } from "@/lib/events/format";
import EventForm from "../EventForm";

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default async function NewEventPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (!authorize(user, "event:create")) {
    redirect("/events");
  }

  const [universities, departments] = await Promise.all([
    prisma.university.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    prisma.department.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
  ]);

  const {
    registrationDeadline: defaultDeadline,
    eventStart: defaultStart,
    eventEnd: defaultEnd,
  } = getDefaultEventDates();

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Create Event</h1>
        <Link href="/my-events" className="ec-btn ec-btn-outline text-sm">
          <ArrowLeftIcon className="h-4 w-4" />
          <span>My Events</span>
        </Link>
      </header>

      <EventForm
        modeKind="create"
        universities={universities}
        departments={departments}
        initialValues={{
          title: "",
          description: "",
          guidelines: "",
          eligibility: "",
          eventType: "COMPETITION",
          mode: "OFFLINE",
          venue: "",
          onlineLink: "",
          departmentId: user.departmentId || departments[0]?.id || "",
          hostUniversityId: user.universityId || universities[0]?.id || "",
          registrationFee: "0",
          prizePool: "0",
          capacity: "",
          registrationUrl: "",
          rulebookUrl: "",
          rulebookFileId: null,
          rulebookFileName: null,
          registrationDeadline: toLocalDateTimeInput(defaultDeadline),
          eventStart: toLocalDateTimeInput(defaultStart),
          eventEnd: toLocalDateTimeInput(defaultEnd),
        }}
      />
    </main>
  );
}
