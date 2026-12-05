import { execSync } from "child_process";
import { existsSync, readFileSync, rmSync } from "fs";
import os from "os";
import path from "path";

const reportFile = path.join(
  os.tmpdir(),
  `campus-connect-vitest-${Date.now()}.json`
);

function resolveCmd(cmd) {
  if (process.platform === "win32") return cmd;
  return cmd.replaceAll(".cmd", "");
}

function runStep(name, cmd) {
  console.info(`\n=== Running: ${name} ===`);
  try {
    execSync(resolveCmd(cmd), { stdio: "inherit" });
    return true;
  } catch {
    return false;
  }
}

const lintPass = runStep("Lint (eslint)", "npm.cmd run lint");
const typecheckPass = runStep("Typecheck (tsc --noEmit)", "npx.cmd tsc --noEmit");
const testPass = runStep(
  "Tests (vitest)",
  `npx.cmd vitest run --reporter=default --reporter=json --outputFile="${reportFile}"`
);
const auditPass = runStep("Dependency audit (npm audit)", "npm.cmd audit");

const suitePassMap = new Map();
if (existsSync(reportFile)) {
  try {
    const parsed = JSON.parse(readFileSync(reportFile, "utf8"));
    for (const fileResult of parsed.testResults ?? []) {
      const normalized = String(fileResult.name || "").replace(/\\/g, "/");
      const base = normalized.split("/").slice(-2).join("/");
      suitePassMap.set(base, fileResult.status === "passed");
    }
  } finally {
    rmSync(reportFile, { force: true });
  }
}

function suiteStatus(relPath) {
  if (!suitePassMap.has(relPath)) return "FAIL";
  return suitePassMap.get(relPath) ? "PASS" : "FAIL";
}

const checklist = [
  { label: "Lint (eslint)", status: lintPass ? "PASS" : "FAIL" },
  { label: "Typecheck (tsc --noEmit)", status: typecheckPass ? "PASS" : "FAIL" },
  {
    label: "Database CHECK constraints (users, events, files, hub, reports)",
    status: suiteStatus("tests/db-check-constraints.test.ts"),
  },
  {
    label: "Adapters (StubScanner, LocalDiskStorage, InMemoryRateLimiter)",
    status: suiteStatus("tests/adapters.test.ts"),
  },
  {
    label: "WCAG 2.1 AA contrast checks in light & dark themes",
    status: suiteStatus("tests/contrast.test.ts"),
  },
  {
    label: "RBAC matrix, sessions, logout 401, login 429 rate limit, profile",
    status: suiteStatus("tests/auth-session-rbac.test.ts"),
  },
  {
    label: "Event constraints, filters, concurrent capacity, PDF upload checks",
    status: suiteStatus("tests/events-filters-concurrency-upload.test.ts"),
  },
  {
    label: "Workflow state machine, IDOR, admin console, PENDING hidden",
    status: suiteStatus("tests/workflow-admin-idor.test.ts"),
  },
  {
    label: "Department hub posting rules, hidden redaction, duplicate report, XSS",
    status: suiteStatus("tests/department-hub.test.ts"),
  },
  {
    label: "Full seed idempotency, all 5 account logins, event title XSS",
    status: suiteStatus("tests/seed.test.ts"),
  },
  {
    label: "Dependency security audit (npm audit)",
    status: auditPass ? "PASS" : "FAIL",
  },
];

console.info("\n=== SECTION 6 VERIFICATION CHECKLIST ===");
for (const item of checklist) {
  console.info(`[${item.status}] ${item.label}`);
}

const anyFailed =
  !lintPass ||
  !typecheckPass ||
  !testPass ||
  !auditPass ||
  checklist.some((c) => c.status !== "PASS");

if (anyFailed) {
  process.exit(1);
}
