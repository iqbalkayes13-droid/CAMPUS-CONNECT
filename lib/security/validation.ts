import { z } from "zod";
import { isCommonPassword } from "./password";

export const DEGREE_LEVELS = ["BACHELORS", "MASTERS"] as const;
export const USER_ROLES = ["STUDENT", "ORGANIZER", "ADMIN"] as const;
export const USER_STATUSES = ["ACTIVE", "SUSPENDED"] as const;

export type DegreeLevel = (typeof DEGREE_LEVELS)[number];
export type UserRole = (typeof USER_ROLES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const httpUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long")
  .refine(isSafeHttpUrl, "URL must start with http:// or https://");

export const emailSchema = z
  .string()
  .trim()
  .email("Please enter a valid email address")
  .max(254, "Email is too long")
  .transform((val) => val.toLowerCase());

export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(72, "Password must be at most 72 characters")
  .refine(
    (val) => !isCommonPassword(val),
    "Please choose a stronger, less common password"
  );

export const signupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(80, "Name must be at most 80 characters"),
    email: emailSchema,
    password: passwordSchema,
    universityId: z.string().trim().min(1, "University is required").max(64),
    departmentId: z.string().trim().min(1, "Department is required").max(64),
    degreeLevel: z.enum(DEGREE_LEVELS, {
      message: "Degree level must be BACHELORS or MASTERS",
    }),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, "Password is required").max(72),
  })
  .strict();

export const profileUpdateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(80, "Name must be at most 80 characters"),
    universityId: z.string().trim().min(1, "University is required").max(64),
    departmentId: z.string().trim().min(1, "Department is required").max(64),
    degreeLevel: z.enum(DEGREE_LEVELS, {
      message: "Degree level must be BACHELORS or MASTERS",
    }),
  })
  .strict();

export const roleChangeSchema = z
  .object({
    role: z.enum(USER_ROLES, {
      message: "Role must be STUDENT, ORGANIZER, or ADMIN",
    }),
  })
  .strict();
