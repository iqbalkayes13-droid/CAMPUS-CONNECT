import { mkdir, readFile, rm, stat, writeFile } from "fs/promises";
import path from "path";

export interface StorageAdapter {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

/**
 * Default local-disk file storage outside `public/`.
 * Files must only be served after authorization via `/api/files/[id]`.
 * Swap in production by implementing `StorageAdapter` for S3, GCS, or R2.
 */
export class LocalDiskStorage implements StorageAdapter {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    const configured = rootDir ?? process.env.STORAGE_ROOT ?? "./storage";
    this.rootDir = path.resolve(process.cwd(), configured);
  }

  private resolveSafePath(key: string): string {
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
    const targetPath = path.resolve(this.rootDir, normalized);
    const rootWithSep = this.rootDir.endsWith(path.sep)
      ? this.rootDir
      : `${this.rootDir}${path.sep}`;
    if (!targetPath.startsWith(rootWithSep)) {
      throw new Error("Storage path escapes root directory");
    }
    return targetPath;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    await mkdir(path.dirname(targetPath), { recursive: true });
    await writeFile(targetPath, data);
  }

  async get(key: string): Promise<Buffer | null> {
    const targetPath = this.resolveSafePath(key);
    try {
      return await readFile(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    try {
      await rm(targetPath, { force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  async exists(key: string): Promise<boolean> {
    const targetPath = this.resolveSafePath(key);
    try {
      const info = await stat(targetPath);
      return info.isFile();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw error;
    }
  }
}

export const storageAdapter: StorageAdapter = new LocalDiskStorage();
