import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import prisma from "@/lib/db";
import { ArrowLeftIcon } from "@/components/Icons";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import type { EventMode, EventType } from "@/lib/events/validation";
import EventForm from "../../EventForm";

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default async function EditEventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { id } = await params;

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      rulebookFile: { select: { id: true, originalName: true } },
    },
  });

  if (!event) {
    notFound();
  }

  if (
    !authorize(user, "event:update", {
      organizerId: event.organizerId,
      status: event.status,
    })
  ) {
    redirect(`/events/${event.id}`);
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

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Edit Event</h1>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
            Current status: {event.status}
          </p>
        </div>
        <Link href={`/events/${event.id}`} className="ec-btn ec-btn-outline text-sm">
          <ArrowLeftIcon className="h-4 w-4" />
          <span>Back to Event</span>
        </Link>
      </header>

      <EventForm
        modeKind="edit"
        universities={universities}
        departments={departments}
        initialValues={{
          id: event.id,
          title: event.title,
          description: event.description,
          guidelines: event.guidelines,
          eligibility: event.eligibility,
          eventType: event.eventType as EventType,
          mode: event.mode as EventMode,
          venue: event.venue ?? "",
          onlineLink: event.onlineLink ?? "",
          departmentId: event.departmentId,
          hostUniversityId: event.hostUniversityId,
          registrationFee: String(event.registrationFee),
          prizePool: String(event.prizePool),
          capacity: event.capacity !== null ? String(event.capacity) : "",
          registrationUrl: event.registrationUrl ?? "",
          rulebookUrl: event.rulebookUrl ?? "",
          rulebookFileId: event.rulebookFileId,
          rulebookFileName: event.rulebookFile?.originalName ?? null,
          registrationDeadline: toLocalDateTimeInput(event.registrationDeadline),
          eventStart: toLocalDateTimeInput(event.eventStart),
          eventEnd: toLocalDateTimeInput(event.eventEnd),
        }}
      />
    </main>
  );
}
