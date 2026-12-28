// Local terminal only. No credential in CLI arguments, stdout or shell history.
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "dotenv";
import { stdin, stdout } from "node:process";
import { emitKeypressEvents } from "node:readline";

const file = new URL("./.env", import.meta.url);
function stop(reason) {
  console.error(reason);
  process.exit(1);
}
if (!stdin.isTTY || !stdout.isTTY) stop("Run this in an interactive terminal.");
let original;
try {
  original = readFileSync(file, "utf8");
} catch {
  stop("Set up the API .env first with npm run db:local.");
}
if (parse(original).GEMINI_API_KEY)
  stop(
    "An API key is already saved. Edit services/api/.env privately to rotate it.",
  );
if (process.env.GEMINI_API_KEY)
  stop("The server environment already supplies a key.");
emitKeypressEvents(stdin);
stdin.setRawMode(true);
stdout.write(
  "Paste your Gemini API key (hidden), then press Enter. Ctrl+C cancels. ",
);
let value = "";
stdin.on("keypress", (char, key) => {
  if (key?.ctrl && key.name === "c") {
    stdin.setRawMode(false);
    process.exit(130);
  }
  if (key?.name === "backspace") {
    value = value.slice(0, -1);
    return;
  }
  if (!["return", "enter"].includes(key?.name)) {
    if (char && !key?.ctrl && !key?.meta && char.length === 1) value += char;
    return;
  }
  stdin.setRawMode(false);
  stdin.pause();
  stdout.write("\n");
  value = value.trim();
  if (!/^[A-Za-z0-9_.-]{20,512}$/.test(value))
    stop("Invalid key format. No changes saved.");
  const line = "GEMINI_API_KEY=" + value;
  const empty =
    /^[ \t]*(?:export[ \t]+)?GEMINI_API_KEY[ \t]*=[ \t]*(?:""|'')?[ \t]*(?:#.*)?$/m;
  const updated = empty.test(original)
    ? original.replace(empty, line)
    : original + "\n" + line + "\n";
  if (
    parse(updated).GEMINI_API_KEY !== value ||
    readFileSync(file, "utf8") !== original
  )
    stop("Configuration changed. No changes saved.");
  writeFileSync(file, updated, { mode: 0o600 });
  console.log(
    "Saved in services/api/.env. Restart the API and run npm run eval:ai to verify.",
  );
  process.exit(0);
});
