import "./guard.mjs";
import next from "next";
import { preview } from "vite";
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { buildApp } from "../dist/app.js";

const host = "127.0.0.1";
const local = (port) => "http://localhost:" + port;
// Let the OS choose free loopback ports even while the dev servers are running.
async function allocatePort() {
  const probe = createServer().listen(0, host);
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}
const ports = {
  customer: await allocatePort(),
  admin: await allocatePort(),
  operator: await allocatePort(),
};
const apiPort = await allocatePort();
const allowedOrigins = new Set([...Object.values(ports), apiPort].map(local));
const close = [];
let browser;
async function page(name, width = 1250) {
  const tab = await browser.newPage({ viewport: { width, height: 900 } });
  tab.setDefaultTimeout(10000);
  tab.on("pageerror", (e) => console.error("Page error", e.message));
  tab.on("response", (res) => {
    if (res.status() >= 400 && res.status() !== 401)
      console.error(res.url(), res.status());
  });
  // Change just the origin baked into the client builds. The entire request
  // still goes through Chrome, CORS and cookies to this test's real Fastify API.
  await tab.addInitScript((testApi) => {
    const fetchRequest = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (
        typeof input === "string" &&
        input.startsWith("http://localhost:4000/")
      )
        input = testApi + input.slice("http://localhost:4000".length);
      return fetchRequest(input, init);
    };
  }, local(apiPort));
  await tab.route("**/*", (route) =>
    allowedOrigins.has(new URL(route.request().url()).origin)
      ? route.continue()
      : route.abort(),
  );
  await tab.goto(local(ports[name]));
  return tab;
}
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const fill = (p, key, value) => p.locator('[name="' + key + '"]').fill(value);
const visible = (p, text) =>
  p.getByText(text, { exact: false }).first().waitFor();
const fits = async (p) =>
  assert.ok(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    "Overflow on " + p.url(),
  );
const password = randomBytes(20).toString("hex");
async function credentials(p, email, pw = password) {
  await fill(p, "email", email);
  await fill(p, "password", pw);
}

try {
  for (const [name, port] of Object.entries(ports))
    process.env[name.toUpperCase() + "_ORIGIN"] = local(port);
  const api = await buildApp(undefined, false);
  await api.listen({ host, port: apiPort });
  close.push(() => api.close());
  const app = next({ dev: false, dir: resolve("../../apps/customer") });
  await app.prepare();
  const server = createServer(app.getRequestHandler()).listen(
    ports.customer,
    host,
  );
  await once(server, "listening");
  close.push(async () => {
    server.closeAllConnections();
    server.close();
    await app.close();
  });
  for (const name of ["admin", "operator"]) {
    const vite = await preview({
      root: resolve("../../apps/" + name),
      configFile: false,
      preview: { host, port: ports[name], strictPort: true },
    });
    close.push(() => vite.close());
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const c = await page("customer", 390);
  await c.locator('input[type="date"]').waitFor();
  await c.waitForFunction(
    () => document.querySelector('input[type="date"]').value !== "",
  );
  await visible(c, "10% off up to");
  await fits(c);
  await click(c, "Ask BusEase");
  await click(c, "Bengaluru to Hyderabad tomorrow");
  await visible(c, "Showing 4 of 6");
  const chat = c.getByRole("dialog", { name: "BusEase Travel Assistant" });
  await chat.locator(".be-option").first().waitFor();
  assert.equal(await chat.locator(".be-option").count(), 4);
  assert.match(
    await chat.locator(".be-option a").first().getAttribute("href"),
    /^\/trip\//,
  );
  await click(c, "Seats on option 1");
  await visible(c, "Available seats & fares");
  assert.ok((await chat.locator(".be-option li").count()) > 0);
  assert.ok(await chat.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await fits(c);
  await c.setViewportSize({ width: 1280, height: 800 });
  await c
    .getByRole("textbox", { name: "Travel question", exact: true })
    .fill("Cancellation fees");
  await click(c, "Send travel question");
  await visible(c, "Cancellation and refund fees");
  await visible(c, "10% of the discounted fare");
  await c.keyboard.press("Escape");
  await chat.waitFor({ state: "hidden" });
  await click(c, "Ask BusEase");
  await click(c, "Clear conversation");
  await visible(c, "Where are you headed?");
  await click(c, "Close assistant");
  await c.setViewportSize({ width: 390, height: 900 });
  console.log(
    "PASS mobile and desktop chat, trip link, live seat labels, policy citation and reset",
  );
  await click(c, "Swap cities");
  assert.equal(await c.locator('input[name="to"]').inputValue(), "Bengaluru");
  await click(c, "Swap cities");
  await click(c, "Find buses");
  await visible(c, "6 of 6 buses");
  await c.getByLabel("Seat type").selectOption("Sleeper");
  await visible(c, "3 of 6 buses");
  await c.getByLabel("Sort buses").selectOption("price");
  assert.ok(
    (await c.locator(".fare strong").first().innerText()).includes("999"),
  );
  await fits(c);
  await c.getByRole("link", { name: "Select" }).first().click();
  await c.getByRole("button", { name: /Seat 1C, available/i }).click();
  await click(c, "Create an account");
  await fill(c, "name", "Test Rider");
  await credentials(c, "rider@example.org");
  await click(c, "Create account");
  await fill(c, "phone", "9000000000");
  await c.locator('select[name="boardId"]').selectOption({ index: 1 });
  await c.locator('select[name="promoCode"]').selectOption("EASY10");
  await visible(c, "You save");
  await fits(c);
  await c.getByRole("button", { name: /Hold seats/ }).click();
  await click(c, "Confirm demo booking");
  await visible(c, "Hebbal");
  await visible(c, "with EASY10");
  await visible(c, "Print ticket");
  await fits(c);
  await c.getByRole("link", { name: "My bookings" }).click();
  await c.locator(".ticket-row").first().click();
  await click(c, "Review cancellation");
  await fill(c, "reason", "Travel dates changed");
  await click(c, "Confirm cancellation");
  await visible(c, "Refund reference");
  await fits(c);
  console.log("PASS customer mobile checkout, history, ticket and refund");

  const o = await page("operator", 390);
  await click(o, "Apply as an operator");
  await fill(o, "name", "Operator Test");
  await fill(o, "company", "Test Wheels");
  await credentials(o, "wheels@example.org");
  await click(o, "Submit application");
  await visible(o, "PENDING");
  const a = await page("admin");
  await credentials(a, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  await click(a, "Sign in");
  await visible(a, "Service overview");
  await click(a, "Operators");
  await click(a, "Approve");
  await a
    .getByRole("button", { name: "Approve" })
    .waitFor({ state: "detached" });
  await visible(a, "Test Wheels");
  await click(a, "Bookings");
  await a.locator(".ticket-row").first().click();
  await visible(a, "Test Rider");
  console.log("PASS admin overview, approval, booking inspection");

  await click(o, "Refresh status");
  await o.locator("summary").click();
  await fill(o, "registrationNo", "BE-9000");
  await fill(o, "model", "Morning Bus");
  await click(o, "Save");
  await visible(o, "Morning Bus");
  await click(o, "Trips");
  await o.locator("summary").click();
  for (const [key, label] of [
    ["from", "Chennai"],
    ["to", "Mysuru"],
  ]) {
    await o.locator('[name="' + key + 'CityId"]').selectOption({ label });
  }
  const day = new Date(Date.now() + 86400000 * 4).toISOString().slice(0, 10);
  await fill(o, "departureAt", day + "T10:30");
  await fill(o, "arrivalAt", day + "T17:30");
  await fill(o, "baseFare", "900");
  await click(o, "Save");
  await visible(o, "View manifest");
  await fits(o);
  await click(o, "View manifest");
  await visible(o, "0 confirmed booking");
  console.log("PASS operator application, fleet, schedule and manifest");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  for (const fn of close.reverse()) await fn();
}
process.exit(process.exitCode ?? 0);
