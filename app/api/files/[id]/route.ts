import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { storageAdapter } from "@/lib/adapters/storage";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const rateLimited = await enforceGeneralApiRateLimit(request);
  if (rateLimited) return rateLimited;

  const { id } = await params;

  const file = await prisma.file.findUnique({
    where: { id },
    include: {
      events: {
        select: { status: true },
      },
    },
  });

  if (!file) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const publicEvent = file.events.find(
    (e) => e.status === "PUBLISHED" || e.status === "CANCELLED"
  );
  const attachedEventStatus = publicEvent?.status;

  const user = await getCurrentUser(request);
  if (
    !authorize(user, "file:read", {
      ownerId: file.ownerId,
      attachedEventStatus,
    })
  ) {
    return NextResponse.json(
      { error: user ? "Forbidden" : "Unauthorized" },
      { status: user ? 403 : 401 }
    );
  }

  const data = await storageAdapter.get(file.storageKey);
  if (!data) {
    return NextResponse.json({ error: "File content missing" }, { status: 404 });
  }

  const safeFilename = file.originalName.replace(/[^a-zA-Z0-9._-]/g, "_");

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(data.length),
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": publicEvent ? "public, max-age=300" : "private, no-store",
    },
  });
}
