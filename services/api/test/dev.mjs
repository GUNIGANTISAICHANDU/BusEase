// Optional smoke test of the real workspace dev commands on the private local cluster.
import concurrently from "concurrently";
import { execFileSync } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../../../", import.meta.url)));
const local = (...args) =>
  execFileSync(process.execPath, ["services/api/prisma/local.mjs", ...args], {
    windowsHide: true,
    stdio: "inherit",
  });
async function ready(port, path, needle) {
  const url = "http://127.0.0.1:" + port + path;
  for (let i = 0; i < 20; i++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (response.ok && (await response.text()).includes(needle)) {
        console.log("Ready", url);
        return;
      }
    } catch {}
    await pause(1000);
  }
  throw new Error("Unavailable " + url);
}
local();
try {
  const { commands, result } = concurrently(
    ["api", "admin", "operator", "customer"].map((name) => ({
      name,
      command: "npm run dev:" + name,
    })),
    { killOthersOn: ["failure", "success"] },
  );
  const stopped = result.catch(() => {});
  try {
    await Promise.all([
      ready(4000, "/cities", "Bengaluru"),
      ready(3000, "/", "Find buses"),
      ready(5173, "/", "BusEase Admin"),
      ready(5174, "/", "BusEase Operator"),
    ]);
    console.log("All four dev services responded.");
  } finally {
    commands.forEach((c) => c.kill());
    await stopped;
  }
} finally {
  local("stop");
}
