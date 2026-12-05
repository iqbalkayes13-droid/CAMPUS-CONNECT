import { execFile } from "child_process";
import path from "path";
import { promisify } from "util";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { resetPrisma } from "@/lib/db";

const execFileAsync = promisify(execFile);

export interface TestDbHandle {
  databaseUrl: string;
  cleanup: () => Promise<void>;
}

function appendSchemaParam(rawUrl: string, schemaName: string): string {
  const url = new URL(rawUrl);
  url.searchParams.set("schema", schemaName);
  return url.toString();
}

async function runPostgresMigrateDeploy(databaseUrl: string): Promise<void> {
  const prismaCli = path.resolve(
    process.cwd(),
    "node_modules",
    "prisma",
    "build",
    "index.js"
  );
  await execFileAsync(process.execPath, [prismaCli, "migrate", "deploy"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
    },
  });
}

/**
 * Configures an isolated PostgreSQL database for tests.
 * - Uses `TEST_DATABASE_URL` (never the main `DATABASE_URL`) when set, scoped to a suite schema.
 * - Falls back to an isolated in-memory PGlite TCP server when `TEST_DATABASE_URL` is unset.
 */
export async function setupTestDatabase(
  suiteName: string
): Promise<TestDbHandle> {
  await resetPrisma();

  const mainUrl = process.env.DATABASE_URL;
  const externalTestUrl = process.env.TEST_DATABASE_URL?.trim();

  if (externalTestUrl) {
    if (mainUrl && externalTestUrl === mainUrl) {
      throw new Error(
        "TEST_DATABASE_URL must be separate from DATABASE_URL so tests never touch the main database."
      );
    }

    const safeSchema = `test_${suiteName.replace(/[^a-zA-Z0-9_]/g, "_")}_${Date.now()}`;
    const scopedUrl = appendSchemaParam(externalTestUrl, safeSchema);
    process.env.DATABASE_URL = scopedUrl;

    await runPostgresMigrateDeploy(scopedUrl);

    return {
      databaseUrl: scopedUrl,
      cleanup: async () => {
        await resetPrisma();
      },
    };
  }

  const pg = new PGlite();
  await pg.waitReady;
  const server = new PGLiteSocketServer({
    db: pg,
    host: "127.0.0.1",
    port: 0,
    maxConnections: 20,
  });
  await server.start();

  const conn = server.getServerConn(); // "127.0.0.1:<port>"
  const pgliteUrl = `postgresql://postgres:postgres@${conn}/postgres?sslmode=disable&connection_limit=1&pool_timeout=30`;

  process.env.TEST_DATABASE_URL = pgliteUrl;
  process.env.DATABASE_URL = pgliteUrl;

  await runPostgresMigrateDeploy(pgliteUrl);

  return {
    databaseUrl: pgliteUrl,
    cleanup: async () => {
      await resetPrisma();
      await server.stop();
      await pg.close();
      delete process.env.TEST_DATABASE_URL;
    },
  };
}
