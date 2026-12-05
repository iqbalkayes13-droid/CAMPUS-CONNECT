import prisma from "@/lib/db";

export interface StorageAdapter {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

function validateSafeKey(key: string): string {
  if (!key || key.includes("\0")) {
    throw new Error("Invalid storage key");
  }
  const normalized = key.replace(/\\/g, "/");
  if (
    normalized.startsWith("/") ||
    normalized.includes("..") ||
    !/^[a-zA-Z0-9._/-]+$/.test(normalized)
  ) {
    throw new Error("Unsafe storage key");
  }
  return normalized;
}

/**
 * PostgreSQL-backed file storage adapter (`stored_objects` table).
 * Files are stored in the database for stateless serverless deployments (e.g. Vercel)
 * and served only after permission checks via `/api/files/[id]`.
 * Swap for S3, R2, or GCS by implementing `StorageAdapter`.
 */
export class DatabaseStorage implements StorageAdapter {
  async put(key: string, data: Buffer): Promise<void> {
    const safeKey = validateSafeKey(key);
    const bytes = new Uint8Array(data);
    await prisma.storedObject.upsert({
      where: { key: safeKey },
      update: { data: bytes },
      create: { key: safeKey, data: bytes },
    });
  }

  async get(key: string): Promise<Buffer | null> {
    const safeKey = validateSafeKey(key);
    const row = await prisma.storedObject.findUnique({
      where: { key: safeKey },
      select: { data: true },
    });
    return row ? Buffer.from(row.data) : null;
  }

  async delete(key: string): Promise<void> {
    const safeKey = validateSafeKey(key);
    await prisma.storedObject.deleteMany({
      where: { key: safeKey },
    });
  }

  async exists(key: string): Promise<boolean> {
    const safeKey = validateSafeKey(key);
    const row = await prisma.storedObject.findUnique({
      where: { key: safeKey },
      select: { key: true },
    });
    return Boolean(row);
  }
}

export const storageAdapter: StorageAdapter = new DatabaseStorage();
