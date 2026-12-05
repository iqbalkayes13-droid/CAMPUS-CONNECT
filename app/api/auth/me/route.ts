import { NextResponse } from "next/server";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { serializeSafeUser } from "@/lib/http/responses";

export async function GET(request: Request) {
  const user = await getCurrentUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authorize(user, "profile:read", { userId: user.id })) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json(
    { user: serializeSafeUser(user) },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
