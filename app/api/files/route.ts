import crypto from "crypto";
import path from "path";
import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { malwareScanner } from "@/lib/adapters/malwareScan";
import { storageAdapter } from "@/lib/adapters/storage";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceGeneralApiRateLimit } from "@/lib/security/rateLimit";

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB
const PDF_MAGIC = Buffer.from("%PDF-", "ascii");

function sanitizeOriginalFilename(name: string): string {
  const base = path.basename(name || "rulebook.pdf");
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  if (!cleaned.toLowerCase().endsWith(".pdf")) {
    return `${cleaned || "rulebook"}.pdf`;
  }
  return cleaned;
}

export async function POST(request: Request) {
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

  if (!authorize(user, "file:upload")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data upload" },
      { status: 400 }
    );
  }

  const uploaded = formData.get("file");
  if (!uploaded || !(uploaded instanceof Blob)) {
    return NextResponse.json(
      { error: "A PDF file field named 'file' is required" },
      { status: 400 }
    );
  }

  if (uploaded.size <= 0) {
    return NextResponse.json(
      { error: "Uploaded file is empty" },
      { status: 400 }
    );
  }

  if (uploaded.size > MAX_PDF_BYTES) {
    return NextResponse.json(
      { error: "PDF file exceeds the 5 MB limit" },
      { status: 400 }
    );
  }

  const rawName =
    "name" in uploaded && typeof uploaded.name === "string"
      ? uploaded.name
      : "rulebook.pdf";

  if (uploaded.type && uploaded.type !== "application/pdf") {
    return NextResponse.json(
      { error: "Only application/pdf uploads are allowed" },
      { status: 400 }
    );
  }

  if (!rawName.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json(
      { error: "File must have a .pdf extension" },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await uploaded.arrayBuffer());
  if (buffer.length > MAX_PDF_BYTES) {
    return NextResponse.json(
      { error: "PDF file exceeds the 5 MB limit" },
      { status: 400 }
    );
  }

  if (
    buffer.length < PDF_MAGIC.length ||
    !buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)
  ) {
    return NextResponse.json(
      { error: "Invalid PDF file: missing %PDF- signature" },
      { status: 400 }
    );
  }

  const scanResult = await malwareScanner.scan(buffer);
  if (!scanResult.clean) {
    return NextResponse.json(
      { error: scanResult.reason ?? "File failed malware scan" },
      { status: 400 }
    );
  }

  const storageKey = `rulebooks/${crypto.randomUUID()}.pdf`;
  const originalName = sanitizeOriginalFilename(rawName);

  await storageAdapter.put(storageKey, buffer);

  try {
    const fileRecord = await prisma.file.create({
      data: {
        ownerId: user.id,
        storageKey,
        originalName,
        mimeType: "application/pdf",
        sizeBytes: buffer.length,
      },
      select: {
        id: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
    });

    await writeAuditLog({
      actorId: user.id,
      action: "FILE_UPLOADED",
      entityType: "FILE",
      entityId: fileRecord.id,
      metadata: {
        originalName,
        sizeBytes: buffer.length,
      },
    });

    return NextResponse.json({ file: fileRecord }, { status: 201 });
  } catch (err) {
    await storageAdapter.delete(storageKey);
    throw err;
  }
}
