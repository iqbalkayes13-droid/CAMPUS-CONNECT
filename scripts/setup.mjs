import { execSync } from "child_process";
import crypto from "crypto";
import { existsSync, readFileSync, writeFileSync } from "fs";
import path from "path";

const root = process.cwd();
const envPath = path.join(root, ".env");
const envExamplePath = path.join(root, ".env.example");

function ensureEnvFile() {
  if (!existsSync(envExamplePath)) {
    throw new Error(".env.example is missing");
  }

  let content = existsSync(envPath)
    ? readFileSync(envPath, "utf8")
    : readFileSync(envExamplePath, "utf8");

  const replacements = new Map([
    ["REPLACE_WITH_64_HEX_RANDOM_SECRET", crypto.randomBytes(32).toString("hex")],
    ["REPLACE_WITH_DEMO_STUDENT_PASSWORD", "CampusStudent#2026"],
    ["REPLACE_WITH_DEMO_ORGANIZER_PASSWORD", "CampusOrganizer#2026"],
    ["REPLACE_WITH_DEMO_ADMIN_PASSWORD", "CampusAdmin#2026"],
  ]);

  let changed = !existsSync(envPath);
  for (const [placeholder, value] of replacements.entries()) {
    if (content.includes(placeholder)) {
      content = content.replaceAll(placeholder, value);
      changed = true;
    }
  }

  if (changed) {
    writeFileSync(envPath, content, "utf8");
    console.info("Prepared .env from .env.example.");
  }

  return content;
}

function run(command) {
  console.info(`> ${command}`);
  execSync(command, { stdio: "inherit", cwd: root });
}

function main() {
  const envContent = ensureEnvFile();
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";

  run(`${npmCmd} install`);
  run(`${npxCmd} prisma generate`);

  if (envContent.includes("REPLACE_WITH_POSTGRES_CONNECTION_STRING")) {
    console.warn(
      "\nDATABASE_URL in .env still contains a placeholder. Set a PostgreSQL connection string in .env, then run:\n  npx prisma migrate deploy\n  npm run seed\n"
    );
    return;
  }

  run(`${npxCmd} prisma migrate deploy`);
  run(`${npmCmd} run seed`);
  console.info("Setup complete. Run `npm run dev` to start the app.");
}

main();
