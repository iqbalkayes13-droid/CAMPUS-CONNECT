import { NextResponse } from "next/server";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { getThreadWithReplies } from "@/lib/hub/queries";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> }
) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authorize(user, "hub:read")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { threadId } = await params;
  const data = await getThreadWithReplies(threadId, user.role, user.id);
  if (!data) {
    return NextResponse.json({ error: "Thread not found" }, { status: 404 });
  }

  return NextResponse.json(
    {
      ...data,
      canPost: authorize(user, "hub:post", { departmentId: data.department.id }),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
