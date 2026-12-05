import type { Prisma } from "@prisma/client";
import prisma from "@/lib/db";
import { authorize, type PolicyUser } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/security/audit";

export type EventTransitionAction =
  | "SUBMIT"
  | "APPROVE"
  | "REJECT"
  | "CANCEL"
  | "REVERT_ON_EDIT";

export interface TransitionEventInput {
  eventId: string;
  action: EventTransitionAction;
  actor: PolicyUser;
  reason?: string;
  tx?: Prisma.TransactionClient;
  now?: Date;
}

export type TransitionEventResult =
  | {
      ok: true;
      event: {
        id: string;
        status: string;
        rejectionReason: string | null;
        submittedAt: Date | null;
        reviewedAt: Date | null;
        reviewedById: string | null;
      };
    }
  | {
      ok: false;
      status: 400 | 403 | 404;
      error: string;
    };

/**
 * Single authoritative state machine for ALL event status transitions.
 * Every transition enforces authorization, validates allowed source states,
 * updates event timestamps/reasons, and records an audit log entry atomically.
 */
export async function transitionEvent(
  input: TransitionEventInput
): Promise<TransitionEventResult> {
  const { eventId, action, actor, reason } = input;
  const now = input.now ?? new Date();

  const execute = async (
    tx: Prisma.TransactionClient
  ): Promise<TransitionEventResult> => {
    const existing = await tx.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        organizerId: true,
        status: true,
        rejectionReason: true,
      },
    });

    if (!existing) {
      return { ok: false, status: 404, error: "Event not found" };
    }

    const fromStatus = existing.status;

    switch (action) {
      case "SUBMIT": {
        if (
          !authorize(actor, "event:submit", {
            organizerId: existing.organizerId,
            status: fromStatus,
          })
        ) {
          return { ok: false, status: 403, error: "Forbidden" };
        }
        if (fromStatus !== "DRAFT" && fromStatus !== "REJECTED") {
          return {
            ok: false,
            status: 400,
            error: `Cannot submit an event from status ${fromStatus}`,
          };
        }

        const updated = await tx.event.update({
          where: { id: eventId },
          data: {
            status: "PENDING_APPROVAL",
            submittedAt: now,
            rejectionReason: null,
          },
          select: {
            id: true,
            status: true,
            rejectionReason: true,
            submittedAt: true,
            reviewedAt: true,
            reviewedById: true,
          },
        });

        await writeAuditLog(
          {
            actorId: actor.id,
            action: "EVENT_SUBMITTED",
            entityType: "EVENT",
            entityId: eventId,
            metadata: { fromStatus, toStatus: "PENDING_APPROVAL" },
          },
          tx
        );

        return { ok: true, event: updated };
      }

      case "APPROVE": {
        if (!authorize(actor, "event:approve", { status: fromStatus })) {
          return { ok: false, status: 403, error: "Forbidden" };
        }
        if (fromStatus !== "PENDING_APPROVAL") {
          return {
            ok: false,
            status: 400,
            error: `Cannot approve an event from status ${fromStatus}`,
          };
        }

        const updated = await tx.event.update({
          where: { id: eventId },
          data: {
            status: "PUBLISHED",
            reviewedById: actor.id,
            reviewedAt: now,
            rejectionReason: null,
          },
          select: {
            id: true,
            status: true,
            rejectionReason: true,
            submittedAt: true,
            reviewedAt: true,
            reviewedById: true,
          },
        });

        await writeAuditLog(
          {
            actorId: actor.id,
            action: "EVENT_APPROVED",
            entityType: "EVENT",
            entityId: eventId,
            metadata: { fromStatus, toStatus: "PUBLISHED" },
          },
          tx
        );

        return { ok: true, event: updated };
      }

      case "REJECT": {
        if (!authorize(actor, "event:reject", { status: fromStatus })) {
          return { ok: false, status: 403, error: "Forbidden" };
        }
        if (fromStatus !== "PENDING_APPROVAL") {
          return {
            ok: false,
            status: 400,
            error: `Cannot reject an event from status ${fromStatus}`,
          };
        }
        const trimmedReason = (reason ?? "").trim();
        if (!trimmedReason || trimmedReason.length > 500) {
          return {
            ok: false,
            status: 400,
            error: "Rejection reason is required (1-500 characters)",
          };
        }

        const updated = await tx.event.update({
          where: { id: eventId },
          data: {
            status: "REJECTED",
            rejectionReason: trimmedReason,
            reviewedById: actor.id,
            reviewedAt: now,
          },
          select: {
            id: true,
            status: true,
            rejectionReason: true,
            submittedAt: true,
            reviewedAt: true,
            reviewedById: true,
          },
        });

        await writeAuditLog(
          {
            actorId: actor.id,
            action: "EVENT_REJECTED",
            entityType: "EVENT",
            entityId: eventId,
            metadata: {
              fromStatus,
              toStatus: "REJECTED",
              reason: trimmedReason,
            },
          },
          tx
        );

        return { ok: true, event: updated };
      }

      case "CANCEL": {
        if (
          !authorize(actor, "event:cancel", {
            organizerId: existing.organizerId,
            status: fromStatus,
          })
        ) {
          return { ok: false, status: 403, error: "Forbidden" };
        }
        if (fromStatus === "CANCELLED") {
          return {
            ok: false,
            status: 400,
            error: "Event is already cancelled",
          };
        }
        if (actor.role !== "ADMIN" && fromStatus !== "PUBLISHED") {
          return {
            ok: false,
            status: 400,
            error: "Organizers can only cancel published events",
          };
        }

        const updated = await tx.event.update({
          where: { id: eventId },
          data: {
            status: "CANCELLED",
          },
          select: {
            id: true,
            status: true,
            rejectionReason: true,
            submittedAt: true,
            reviewedAt: true,
            reviewedById: true,
          },
        });

        await writeAuditLog(
          {
            actorId: actor.id,
            action: "EVENT_CANCELLED",
            entityType: "EVENT",
            entityId: eventId,
            metadata: { fromStatus, toStatus: "CANCELLED" },
          },
          tx
        );

        return { ok: true, event: updated };
      }

      case "REVERT_ON_EDIT": {
        if (
          !authorize(actor, "event:update", {
            organizerId: existing.organizerId,
            status: fromStatus,
          })
        ) {
          return { ok: false, status: 403, error: "Forbidden" };
        }
        if (fromStatus !== "PUBLISHED") {
          return {
            ok: false,
            status: 400,
            error: `Cannot revert an event from status ${fromStatus}`,
          };
        }

        const updated = await tx.event.update({
          where: { id: eventId },
          data: {
            status: "PENDING_APPROVAL",
            submittedAt: now,
          },
          select: {
            id: true,
            status: true,
            rejectionReason: true,
            submittedAt: true,
            reviewedAt: true,
            reviewedById: true,
          },
        });

        await writeAuditLog(
          {
            actorId: actor.id,
            action: "EVENT_REVERTED_TO_PENDING",
            entityType: "EVENT",
            entityId: eventId,
            metadata: { fromStatus, toStatus: "PENDING_APPROVAL" },
          },
          tx
        );

        return { ok: true, event: updated };
      }

      default:
        return { ok: false, status: 400, error: "Invalid transition action" };
    }
  };

  if (input.tx) {
    return execute(input.tx);
  }
  return prisma.$transaction(execute);
}
