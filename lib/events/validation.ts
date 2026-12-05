import { z } from "zod";
import { isSafeHttpUrl } from "@/lib/security/validation";

export const EVENT_TYPES = [
  "COMPETITION",
  "SEMINAR",
  "WORKSHOP",
  "HACKATHON",
] as const;

export const EVENT_MODES = ["ONLINE", "OFFLINE"] as const;

export const EVENT_STATUSES = [
  "DRAFT",
  "PENDING_APPROVAL",
  "REJECTED",
  "PUBLISHED",
  "CANCELLED",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];
export type EventMode = (typeof EVENT_MODES)[number];
export type EventStatus = (typeof EVENT_STATUSES)[number];

const optionalUrlField = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (val) => val === null || (val.length <= 2048 && isSafeHttpUrl(val)),
    "Must be a valid http:// or https:// URL"
  );

const optionalIdField = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine((val) => val === null || val.length <= 64, "Invalid ID");

const optionalVenueField = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (val) => val === null || val.length <= 300,
    "Venue must be at most 300 characters"
  );

const optionalCapacityField = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val, ctx) => {
    if (val === null || val === undefined || val === "") return null;
    const num = typeof val === "number" ? val : Number(val);
    if (!Number.isInteger(num) || num <= 0 || num > 100_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Capacity must be a positive whole number (max 100,000)",
      });
      return z.NEVER;
    }
    return num;
  });

const dateTimeField = (label: string) =>
  z
    .union([z.string(), z.date()])
    .transform((val, ctx) => {
      const date = val instanceof Date ? val : new Date(val);
      if (Number.isNaN(date.getTime())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} must be a valid date and time`,
        });
        return z.NEVER;
      }
      return date;
    });

export const eventInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Title is required")
      .max(120, "Title must be at most 120 characters"),
    description: z
      .string()
      .trim()
      .min(1, "Description is required")
      .max(5000, "Description must be at most 5000 characters"),
    guidelines: z
      .string()
      .trim()
      .min(1, "Guidelines are required")
      .max(5000, "Guidelines must be at most 5000 characters"),
    eligibility: z
      .string()
      .trim()
      .min(1, "Eligibility is required")
      .max(500, "Eligibility must be at most 500 characters"),
    eventType: z.enum(EVENT_TYPES, {
      message: "Event type must be COMPETITION, SEMINAR, WORKSHOP, or HACKATHON",
    }),
    mode: z.enum(EVENT_MODES, {
      message: "Mode must be ONLINE or OFFLINE",
    }),
    venue: optionalVenueField,
    onlineLink: optionalUrlField,
    departmentId: z.string().trim().min(1, "Department is required").max(64),
    hostUniversityId: z
      .string()
      .trim()
      .min(1, "Host university is required")
      .max(64),
    registrationFee: z.coerce
      .number()
      .int("Registration fee must be a whole number")
      .min(0, "Registration fee cannot be negative")
      .max(1_000_000, "Registration fee is too high"),
    prizePool: z.coerce
      .number()
      .int("Prize pool must be a whole number")
      .min(0, "Prize pool cannot be negative")
      .max(100_000_000, "Prize pool is too high"),
    capacity: optionalCapacityField,
    registrationUrl: optionalUrlField,
    rulebookUrl: optionalUrlField,
    rulebookFileId: optionalIdField,
    registrationDeadline: dateTimeField("Registration deadline"),
    eventStart: dateTimeField("Event start"),
    eventEnd: dateTimeField("Event end"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.mode === "OFFLINE" && !data.venue) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["venue"],
        message: "Venue is required for offline events",
      });
    }
    if (data.mode === "ONLINE" && !data.onlineLink) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["onlineLink"],
        message: "Online link is required for online events",
      });
    }
    if (data.registrationDeadline.getTime() > data.eventStart.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["registrationDeadline"],
        message: "Registration deadline must be on or before event start",
      });
    }
    if (data.eventEnd.getTime() < data.eventStart.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["eventEnd"],
        message: "Event end must be on or after event start",
      });
    }
  });

export type ValidatedEventInput = z.infer<typeof eventInputSchema>;
