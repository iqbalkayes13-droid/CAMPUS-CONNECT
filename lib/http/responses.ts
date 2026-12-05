import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { formatProfileBadge } from "@/lib/auth/authorize";

export function formatZodError(error: ZodError): {
  error: string;
  fieldErrors: Record<string, string>;
} {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return {
    error: "Validation failed",
    fieldErrors,
  };
}

export async function parseJsonBody(
  request: Request
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  try {
    const data: unknown = await request.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400 }
      ),
    };
  }
}

export interface SafeUserPayload {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  degreeLevel: string;
  universityId: string;
  departmentId: string;
  university: { id: string; code: string; name: string };
  department: { id: string; code: string; name: string };
  badge: string;
}

export function serializeSafeUser(user: {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  degreeLevel: string;
  universityId: string;
  departmentId: string;
  university: { id: string; code: string; name: string };
  department: { id: string; code: string; name: string };
}): SafeUserPayload {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    status: user.status,
    degreeLevel: user.degreeLevel,
    universityId: user.universityId,
    departmentId: user.departmentId,
    university: user.university,
    department: user.department,
    badge: formatProfileBadge({
      universityCode: user.university.code,
      departmentCode: user.department.code,
      degreeLevel: user.degreeLevel,
    }),
  };
}
