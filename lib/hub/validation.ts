import { z } from "zod";

export const createThreadSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Thread title is required")
      .max(120, "Thread title must be at most 120 characters"),
    body: z
      .string()
      .trim()
      .min(1, "Message body is required")
      .max(2000, "Message body must be at most 2000 characters"),
  })
  .strict();

export const createReplySchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, "Reply body is required")
      .max(2000, "Reply body must be at most 2000 characters"),
  })
  .strict();

export const reportMessageSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1, "Report reason is required")
      .max(300, "Report reason must be at most 300 characters"),
  })
  .strict();

export const moderateMessageSchema = z
  .object({
    action: z.enum(["HIDE", "UNHIDE", "DELETE"]),
    reason: z
      .string()
      .trim()
      .max(300, "Reason must be at most 300 characters")
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.action === "HIDE" && (!data.reason || data.reason.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Reason is required when hiding a message",
      });
    }
  });
