import { existsSync, rmSync } from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { StubScanner } from "@/lib/adapters/malwareScan";
import { InMemoryRateLimiter } from "@/lib/adapters/rateLimiter";
import { LocalDiskStorage } from "@/lib/adapters/storage";

const tempStorageDir = path.join(
  os.tmpdir(),
  `campus-connect-storage-test-${Date.now()}`
);

afterAll(() => {
  if (existsSync(tempStorageDir)) {
    rmSync(tempStorageDir, { recursive: true, force: true });
  }
});

describe("Adapters", () => {
  it("StubScanner returns clean and logs stub warning", async () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    const scanner = new StubScanner();
    const res = await scanner.scan(Buffer.from("%PDF-1.4\n"));
    expect(res).toEqual({ clean: true });
    expect(spy).toHaveBeenCalledWith("STUB: no real malware scan");
    spy.mockRestore();
  });

  it("LocalDiskStorage puts, reads, deletes, and blocks path traversal", async () => {
    const storage = new LocalDiskStorage(tempStorageDir);
    const payload = Buffer.from("%PDF-1.7 test content");

    await storage.put("rulebooks/test-1.pdf", payload);
    expect(await storage.exists("rulebooks/test-1.pdf")).toBe(true);

    const readBack = await storage.get("rulebooks/test-1.pdf");
    expect(readBack?.equals(payload)).toBe(true);

    await storage.delete("rulebooks/test-1.pdf");
    expect(await storage.exists("rulebooks/test-1.pdf")).toBe(false);
    expect(await storage.get("rulebooks/test-1.pdf")).toBeNull();

    await expect(storage.put("../escape.pdf", payload)).rejects.toThrow();
    await expect(storage.get("/abs.pdf")).rejects.toThrow();
  });

  it("InMemoryRateLimiter enforces limits and resets", async () => {
    const limiter = new InMemoryRateLimiter();
    const key = "login:127.0.0.1";

    for (let i = 0; i < 5; i++) {
      const r = await limiter.consume(key, 5, 60_000);
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(4 - i);
    }

    const blocked = await limiter.consume(key, 5, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    await limiter.reset(key);
    const afterReset = await limiter.consume(key, 5, 60_000);
    expect(afterReset.allowed).toBe(true);
  });
});
