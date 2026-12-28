// Run only against a freshly initialized, private cluster. Do not consume DATABASE_URL.
import { parse } from "dotenv";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  rmSync,
  existsSync,
  readFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
// The regular suites never send any data to a provider. Pass only the
// dedicated key to the explicit live evaluation subprocess, never to Next.
const live = process.argv.includes("--gemini");
const env = live && existsSync(".env") ? parse(readFileSync(".env")) : {};
const key = process.env.GEMINI_API_KEY?.trim() || env.GEMINI_API_KEY?.trim();
if (live && (!key || /your_key_here|replace[-_ ]me/i.test(key))) {
  console.error(
    "Gemini evaluation NOT SCORED. No GEMINI_API_KEY in services/api/.env or server environment. 0 provider calls.",
  );
  process.exit(2);
}
process.env.GEMINI_API_KEY = "";
process.env.GOOGLE_API_KEY = "";
const win = process.platform === "win32";
const installed = "C:/Program Files/PostgreSQL/19/bin";
const bin =
  process.env.PG_BIN || (win && existsSync(installed) ? installed : "");
const run = (file, args) =>
  execFileSync(file, args, { stdio: "inherit", windowsHide: true });
const pg = (tool, ...args) => run(join(bin, tool + (win ? ".exe" : "")), args);
const node = (...args) => run(process.execPath, args);
const portProbe = createServer().listen(0, "127.0.0.1");
await once(portProbe, "listening");
const port = portProbe.address().port;
portProbe.close();
const dir = mkdtempSync(resolve(".busease-pg-"));
const data = join(dir, "data");
const password = randomBytes(32).toString("hex");
const pwfile = join(dir, "password");
const log = join(dir, "server.log");
let running = false;
try {
  writeFileSync(pwfile, password + "\n", { mode: 0o600 });
  pg(
    "initdb",
    "-D",
    data,
    "-U",
    "busease",
    "--pwfile=" + pwfile,
    "--auth=scram-sha-256",
    "--encoding=UTF8",
    "--locale=C",
  );
  rmSync(pwfile);
  pg(
    "pg_ctl",
    "-D",
    data,
    "-l",
    log,
    "-o",
    "-h 127.0.0.1 -p " + port,
    "-w",
    "start",
  );
  running = true;
  process.env.DATABASE_URL =
    "postgresql://busease:" +
    password +
    "@127.0.0.1:" +
    port +
    "/postgres?schema=public";
  process.env.JWT_SECRET = randomBytes(48).toString("hex");
  process.env.BUSEASE_TEST_CLUSTER = dir;
  process.env.NODE_ENV = "test";
  process.env.ADMIN_EMAIL = "test-admin@example.org";
  process.env.ADMIN_PASSWORD = randomBytes(20).toString("hex");
  node("../../node_modules/prisma/build/index.js", "migrate", "deploy");
  node("--import", "tsx", "prisma/seed.ts");
  node("--import", "tsx", "prisma/admin.ts");
  if (live) {
    process.env.GEMINI_API_KEY = key;
    process.env.GEMINI_MODEL ||= env.GEMINI_MODEL || "";
    node("test/evaluate.mjs");
  } else {
    node("--test", "test/assistant.mjs");
    node("--test", "test/integration.mjs");
  }
  if (process.argv.includes("--browser")) node("test/browser.mjs");
} catch (error) {
  if (!running && existsSync(log)) console.error(readFileSync(log, "utf8"));
  console.error("Isolated tests failed", error.code ?? error.status);
  process.exitCode = 1;
} finally {
  if (running) pg("pg_ctl", "-D", data, "-m", "fast", "-w", "stop");
  if (!existsSync(join(data, "postmaster.pid")))
    rmSync(dir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 500,
    });
}
