import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { StubScanner } from "@/lib/adapters/malwareScan";
import { DatabaseRateLimiter } from "@/lib/adapters/rateLimiter";
import { DatabaseStorage } from "@/lib/adapters/storage";
import { setupTestDatabase, type TestDbHandle } from "./helpers/testDb";

let dbHandle: TestDbHandle;

beforeAll(async () => {
  dbHandle = await setupTestDatabase("adapters");
});

afterAll(async () => {
  await dbHandle?.cleanup();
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

  it("DatabaseStorage puts, reads, deletes in PostgreSQL and blocks unsafe keys", async () => {
    const storage = new DatabaseStorage();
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

  it("DatabaseRateLimiter enforces limits across independent instances and resets", async () => {
    const instanceA = new DatabaseRateLimiter();
    const instanceB = new DatabaseRateLimiter();
    const key = "login:127.0.0.1";

    for (let i = 0; i < 3; i++) {
      const r = await instanceA.consume(key, 5, 60_000);
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(4 - i);
    }

    // Separate serverless instance shares the same PostgreSQL bucket
    for (let i = 3; i < 5; i++) {
      const r = await instanceB.consume(key, 5, 60_000);
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(4 - i);
    }

    const blocked = await instanceA.consume(key, 5, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    await instanceB.reset(key);
    const afterReset = await instanceA.consume(key, 5, 60_000);
    expect(afterReset.allowed).toBe(true);
  });
});
