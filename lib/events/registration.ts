import { Prisma } from "@prisma/client";
import prisma from "@/lib/db";

const eventLocks = new Map<string, Promise<void>>();

/**
 * Serializes registration attempts per eventId within the Node process so
 * SQLite concurrent requests queue cleanly rather than racing on snapshot reads.
 */
async function withEventLock<T>(
  eventId: string,
  fn: () => Promise<T>
): Promise<T> {
  const previous = eventLocks.get(eventId) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current);
  eventLocks.set(eventId, chained);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (eventLocks.get(eventId) === chained) {
      eventLocks.delete(eventId);
    }
  }
}

export type RegistrationOutcome =
  | { ok: true; registrationId: string; registeredCount: number }
  | { ok: false; status: 400 | 404 | 409; error: string };

export async function registerForEvent(
  eventId: string,
  userId: string,
  now: Date = new Date()
): Promise<RegistrationOutcome> {
  return withEventLock(eventId, async () => {
    const maxRetries = 5;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await prisma.$transaction(
          async (tx) => {
            const event = await tx.event.findUnique({
              where: { id: eventId },
              select: {
                id: true,
                status: true,
                capacity: true,
                registrationDeadline: true,
              },
            });

            if (!event) {
              return { ok: false, status: 404, error: "Event not found" } as const;
            }

            if (event.status === "CANCELLED") {
              return {
                ok: false,
                status: 400,
                error: "Registration is closed because this event was cancelled",
              } as const;
            }

            if (event.status !== "PUBLISHED") {
              return {
                ok: false,
                status: 400,
                error: "Event is not open for registration",
              } as const;
            }

            if (event.registrationDeadline.getTime() < now.getTime()) {
              return {
                ok: false,
                status: 400,
                error: "Registration deadline has passed",
              } as const;
            }

            const existing = await tx.registration.findUnique({
              where: {
                eventId_userId: { eventId, userId },
              },
              select: { id: true },
            });

            if (existing) {
              return {
                ok: false,
                status: 409,
                error: "You are already registered for this event",
              } as const;
            }

            const currentCount = await tx.registration.count({
              where: { eventId },
            });

            if (event.capacity !== null && currentCount >= event.capacity) {
              return {
                ok: false,
                status: 409,
                error: "This event has reached full capacity",
              } as const;
            }

            const registration = await tx.registration.create({
              data: {
                eventId,
                userId,
              },
            });

            return {
              ok: true,
              registrationId: registration.id,
              registeredCount: currentCount + 1,
            } as const;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === "P2002") {
            return {
              ok: false,
              status: 409,
              error: "You are already registered for this event",
            };
          }
          if (error.code === "P2034" && attempt < maxRetries - 1) {
            continue;
          }
        }
        throw error;
      }
    }

    return {
      ok: false,
      status: 409,
      error: "Please retry your registration",
    };
  });
}

export async function unregisterFromEvent(
  eventId: string,
  userId: string
): Promise<{ ok: true } | { ok: false; status: 404; error: string }> {
  return withEventLock(eventId, async () => {
    const existing = await prisma.registration.findUnique({
      where: {
        eventId_userId: { eventId, userId },
      },
      select: { id: true },
    });

    if (!existing) {
      return {
        ok: false,
        status: 404,
        error: "Registration not found",
      };
    }

    await prisma.registration.delete({
      where: { id: existing.id },
    });

    return { ok: true };
  });
}
