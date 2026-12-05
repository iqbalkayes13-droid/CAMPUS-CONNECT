import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { transitionEvent } from "@/lib/events/workflow";
import { formatZodError, parseJsonBody } from "@/lib/http/responses";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

const transitionRequestSchema = z
  .object({
    action: z.enum(["SUBMIT", "APPROVE", "REJECT", "CANCEL"]),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const csrf = verifyCsrf(request, { requireDoubleSubmit: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const parsed = transitionRequestSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  const { id } = await params;
  const result = await transitionEvent({
    eventId: id,
    action: parsed.data.action,
    actor: user,
    reason: parsed.data.reason,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ event: result.event }, { status: 200 });
}
