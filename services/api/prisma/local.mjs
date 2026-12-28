// Project-owned development cluster. No service registration or existing server connection.
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const dir = resolve(".busease-pg-local");
const data = join(dir, "data");
const marker = join(dir, "port");
const windows = process.platform === "win32";
const installed = "C:/Program Files/PostgreSQL/19/bin";
const bin =
  process.env.PG_BIN || (windows && existsSync(installed) ? installed : "");
const pg = (tool, ...args) =>
  execFileSync(join(bin, tool + (windows ? ".exe" : "")), args, {
    stdio: "inherit",
    windowsHide: true,
  });
const initializing = !existsSync(marker);
if (process.argv[2] === "stop") {
  if (initializing) throw new Error("No project cluster configured.");
  pg("pg_ctl", "-D", data, "-w", "-m", "fast", "stop");
  process.exit(0);
}
if (process.env.NODE_ENV === "production") throw new Error("Development only.");
const port = Number(
  initializing
    ? process.env.BUSEASE_PG_PORT || 55432
    : readFileSync(marker, "utf8"),
);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid local port.");
if (initializing) {
  if (existsSync(".env") || existsSync(dir) || process.env.DATABASE_URL)
    throw new Error(
      "Existing configuration detected. Refusing to overwrite it.",
    );
  mkdirSync(dir, { mode: 0o700 });
  const password = randomBytes(32).toString("hex");
  const temp = join(dir, "init-password");
  writeFileSync(temp, password + "\n", { mode: 0o600, flag: "wx" });
  try {
    pg(
      "initdb",
      "-D",
      data,
      "-U",
      "busease",
      "--pwfile=" + temp,
      "--auth=scram-sha-256",
      "--encoding=UTF8",
      "--locale=C",
    );
  } finally {
    rmSync(temp, { force: true });
  }
  writeFileSync(
    ".env",
    [
      "DATABASE_URL=postgresql://busease:" +
        password +
        "@127.0.0.1:" +
        port +
        "/postgres?schema=public",
      "JWT_SECRET=" + randomBytes(48).toString("hex"),
      "API_HOST=127.0.0.1",
      "API_PORT=4000",
      "",
    ].join("\n"),
    { flag: "wx", mode: 0o600 },
  );
  writeFileSync(marker, String(port), { flag: "wx" });
}
const { DATABASE_URL } = parse(readFileSync(".env"));
const url = new URL(DATABASE_URL);
if (
  url.hostname !== "127.0.0.1" ||
  url.port !== String(port) ||
  url.pathname !== "/postgres" ||
  url.search !== "?schema=public" ||
  url.username !== "busease" ||
  !/^([0-9a-f]{64})$/.test(url.password)
) {
  throw new Error(
    "Configuration does not match the private development database.",
  );
}
if (process.env.DATABASE_URL && process.env.DATABASE_URL !== DATABASE_URL)
  throw new Error(
    "Unset the shell DATABASE_URL before using the private cluster.",
  );
// A crashed development terminal can leave a stale PID file. PostgreSQL itself
// validates the lock and replays its log when starting after an interruption.
const status = spawnSync(
  join(bin, windows ? "pg_ctl.exe" : "pg_ctl"),
  ["-D", data, "status"],
  { windowsHide: true },
);
if (status.status === 3) {
  pg(
    "pg_ctl",
    "-D",
    data,
    "-l",
    join(dir, "server.log"),
    "-o",
    "-h 127.0.0.1 -p " + port,
    "-w",
    "start",
  );
} else if (status.status !== 0) {
  throw new Error("Unable to check the private cluster status.");
}
process.env.DATABASE_URL = DATABASE_URL;
for (const args of [
  ["../../node_modules/prisma/build/index.js", "migrate", "deploy"],
  ["--import", "tsx", "prisma/seed.ts"],
]) {
  execFileSync(process.execPath, args, { stdio: "inherit", windowsHide: true });
}
console.log("Private BusEase database ready on loopback port", port);
