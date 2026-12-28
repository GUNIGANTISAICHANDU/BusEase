import { readFileSync } from "node:fs";
import { join, resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

// Refuse accidental direct runs against a configured workspace or shell database.
const root = fileURLToPath(new URL("../", import.meta.url));
const cluster = resolve(process.env.BUSEASE_TEST_CLUSTER ?? ".");
if (
  dirname(cluster) !== resolve(root) ||
  !/^\.busease-pg-[a-z0-9]{6}$/i.test(basename(cluster)) ||
  process.env.NODE_ENV !== "test"
) {
  throw new Error("Run npm run test:db or npm run test:browser.");
}
const pid = readFileSync(join(cluster, "data", "postmaster.pid"), "utf8").split(
  /\r?\n/,
);
const url = new URL(process.env.DATABASE_URL);
if (
  url.hostname !== "127.0.0.1" ||
  url.port !== pid[3] ||
  url.pathname !== "/postgres" ||
  url.search !== "?schema=public"
) {
  throw new Error("Database URL does not match the isolated cluster.");
}
