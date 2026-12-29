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
let browser, context;
async function page(name, width = 1250) {
  const tab = await context.newPage();
  await tab.setViewportSize({ width, height: 900 });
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
async function previewScreen(tab, name) {
  const directory = process.env.BUSEASE_UI_PREVIEWS;
  if (!directory) return;
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({
    path: resolve(directory, "ui-" + name + ".png"),
    fullPage: true,
    animations: "disabled",
  });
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
  // Real users can use all three tabs with a single browser cookie jar.
  context = await browser.newContext();
  const c = await page("customer", 390);
  await c.locator('input[type="date"]').waitFor();
  await c.waitForFunction(
    () => document.querySelector('input[type="date"]').value !== "",
  );
  await visible(c, "10% off up to");
  await fits(c);
  await previewScreen(c, "mobile");
  await c.setViewportSize({ width: 320, height: 700 });
  await fits(c);
  await c.setViewportSize({ width: 390, height: 900 });
  await fill(c, "from", "Beng");
  await c.getByRole("option", { name: "Bengaluru" }).waitFor();
  await c.keyboard.press("ArrowDown");
  await c.keyboard.press("Enter");
  assert.equal(await c.locator('input[name="from"]').inputValue(), "Bengaluru");
  await click(c, "Open menu");
  await c.getByRole("link", { name: "Offers" }).waitFor();
  await click(c, "Close menu");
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
  await click(c, "Filters");
  await c.getByLabel("Seat type").selectOption("Sleeper");
  await visible(c, "3 of 6 buses");
  await c.getByLabel("Sort buses").selectOption("price");
  assert.ok(
    (await c.locator(".fare strong").first().innerText()).includes("999"),
  );
  await fits(c);
  await click(c, "Filters (1)");
  await previewScreen(c, "results");
  await c.getByRole("link", { name: "Select" }).first().click();
  await c.getByRole("button", { name: /Seat 1C, available/i }).click();
  await fits(c);
  await previewScreen(c, "seat");
  await c.setViewportSize({ width: 1280, height: 900 });
  await fits(c);
  await previewScreen(c, "seat-wide");
  await c.setViewportSize({ width: 390, height: 900 });
  await c.getByRole("link", { name: /Continue/ }).click();
  await c.locator(".jump-checkout").waitFor({ state: "hidden" });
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
  await c.getByLabel("Search bookings").fill("missing-booking");
  await click(c, "No matches · Clear filters");
  await c.getByLabel("Booking status").selectOption("CONFIRMED");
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
  await click(a, "Show password");
  assert.equal(
    await a.locator('[name="password"]').getAttribute("type"),
    "text",
  );
  await click(a, "Hide password");
  await credentials(a, "rider@example.org");
  await click(a, "Sign in");
  await visible(a, "Invalid email or password for this portal.");
  await credentials(a, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  await click(a, "Sign in");
  await visible(a, "Service overview");
  await visible(a, "Next departures");
  await fits(a);
  await previewScreen(a, "dash");
  const days = a.locator(".chart button");
  assert.equal(await days.count(), 7);
  await days.first().click();
  assert.equal(await days.first().getAttribute("aria-pressed"), "true");
  await days.first().click();
  await visible(a, "Next departures");
  await a.setViewportSize({ width: 360, height: 820 });
  await fits(a);
  await previewScreen(a, "dash-small");
  await a.setViewportSize({ width: 1250, height: 900 });
  await a.getByRole("button", { name: /Pending reviews/ }).click();
  assert.equal(await a.getByLabel("Review status").inputValue(), "PENDING");
  await click(a, "Reject");
  await click(a, "Go back");
  await click(a, "Approve");
  await a
    .getByRole("button", { name: "Approve" })
    .waitFor({ state: "detached" });
  await visible(a, "Application approved");
  await click(a, "Operators");
  await visible(a, "Test Wheels");
  await click(a, "Overview");
  await a.getByRole("button", { name: /Confirmed bookings/ }).click();
  assert.equal(await a.getByLabel("Booking status").inputValue(), "CONFIRMED");
  await click(a, "Bookings");
  await a.locator(".ticket-row").first().click();
  await visible(a, "Test Rider");
  console.log("PASS admin overview, approval, booking inspection");

  await click(a, "Overview");
  await click(o, "Refresh status");
  await visible(o, "Start with your first bus");
  await click(o, "Fleet");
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
  await previewScreen(o, "trips");
  await click(o, "Schedule again");
  const tomorrow = new Date(Date.parse(day) + 86400000)
    .toISOString()
    .slice(0, 10);
  assert.equal(
    await o.locator('[name="departureAt"]').inputValue(),
    tomorrow + "T10:30",
  );
  assert.equal(
    await o.locator('[name="arrivalAt"]').inputValue(),
    tomorrow + "T17:30",
  );
  assert.equal(await o.locator('[name="baseFare"]').inputValue(), "900");
  assert.equal(
    await o.locator('[name="toCityId"] option:checked').innerText(),
    "Mysuru",
  );
  await fits(o);
  await previewScreen(o, "repeat");
  await o.locator("summary").click();
  await click(o, "Cancel trip");
  await click(o, "Go back");
  await click(o, "View manifest");
  await visible(o, "0 confirmed booking");
  await click(o, "Overview");
  await visible(o, "Next departures");
  await fits(o);
  await previewScreen(o, "opdash");
  await o.getByRole("button", { name: /Today's departures/ }).click();
  assert.equal(await o.getByLabel("Trip status").inputValue(), "upcoming");
  await visible(o, "No trips match these filters.");
  await click(o, "Clear filters");
  await visible(o, "1 of 1 trips");
  assert.equal(new URL(o.url()).hash, "#trips");
  await click(o, "Schedule again");
  await click(o, "Save");
  await visible(o, "2 of 2 trips");
  // Copying the original trip again must skip the newly occupied day.
  await o.getByRole("button", { name: "Schedule again" }).first().click();
  const freeDay = new Date(Date.parse(day) + 2 * 86400000)
    .toISOString()
    .slice(0, 10);
  assert.equal(
    await o.locator('[name="departureAt"]').inputValue(),
    freeDay + "T10:30",
  );
  assert.equal(await o.locator(".desk-feedback").innerText(), "");
  await o.locator("summary").click();
  await click(o, "Fleet");
  await visible(o, "Morning Bus");
  console.log("PASS operator application, fleet, schedule and manifest");

  await Promise.all([a.reload(), o.reload(), c.reload()]);
  await visible(a, "Service overview");
  await visible(o, "Morning Bus");
  await visible(c, "Refund reference");
  await click(a, "Sign out");
  await a.locator('input[name="email"]').waitFor();
  await Promise.all([o.reload(), c.reload()]);
  await visible(o, "Morning Bus");
  await visible(c, "Refund reference");
  await click(o, "Sign out");
  await credentials(o, "wheels@example.org");
  await click(o, "Sign in");
  await visible(o, "Next departures");
  await click(o, "Fleet");
  await visible(o, "Morning Bus");
  await click(c, "Sign out");
  await c.locator('input[name="email"]').waitFor();
  await o.reload();
  await visible(o, "Morning Bus");
  await credentials(c, "rider@example.org");
  await click(c, "Sign in");
  await visible(c, "Refund reference");
  await a.reload();
  await a.locator('input[name="email"]').waitFor();
  console.log(
    "PASS three independent logins, reloads and sign-outs in one Chrome profile",
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  for (const fn of close.reverse()) await fn();
}
process.exit(process.exitCode ?? 0);
