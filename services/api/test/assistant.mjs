import "./guard.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { buildApp } from "../dist/app.js";
import { nowIST, fresh, redact } from "../dist/assistant/contract.js";
import { execute, retrieve } from "../dist/assistant/tools.js";
import { contextFor, ground, declarations } from "../dist/assistant/gemini.js";

const tomorrow = nowIST(Date.now(), 1);
const question = "Bangalore to Hyderabad tomorrow";
const tripId = "demo-" + tomorrow;

test("BusEase assistant on isolated PostgreSQL", async (t) => {
  const db = new PrismaClient();
  const app = await buildApp(db, false);
  t.after(() => app.close());
  await app.ready();
  const context = { db, cities: ["Bengaluru", "Hyderabad"], state: fresh() };
  const lookup = (name, args) => execute(context, { name, args });
  const f = { from: "Bengaluru", to: "Hyderabad", date: tomorrow };
  function browser() {
    let token = "",
      revision = 0,
      auth = "";
    async function request(url, payload, status = 200) {
      const r = await app.inject({
        url,
        method: payload ? "POST" : "GET",
        payload,
        headers: { cookie: [token, auth].filter(Boolean).join("; ") },
      });
      assert.equal(r.statusCode, status, r.json().message);
      const cookie = r.cookies.find((c) => c.name === "busease_chat");
      if (cookie) {
        assert.ok(cookie.httpOnly && cookie.path === "/assistant");
        token = "busease_chat=" + cookie.value;
      }
      const json = r.json();
      revision = json.revision ?? revision;
      return json;
    }
    return {
      info: () => request("/assistant"),
      request,
      login: (id) => {
        auth = "busease_customer=" + app.jwt.sign({ sub: id, aud: "CUSTOMER" });
      },
      ask: async (message, personalize = false) =>
        (
          await request("/assistant/chat", {
            message,
            personalize,
            mode: "local",
            revision,
          })
        ).answer,
    };
  }
  await t.test(
    "strict tool schemas, read-only allowlist and malformed requests",
    async () => {
      assert.deepEqual(
        declarations.map((d) => d.name),
        ["search_buses", "check_seats", "lookup_policy", "guide"],
      );
      await assert.rejects(lookup("run_sql", {}), { status: 422 });
      await assert.rejects(lookup("search_buses", { ...f, sql: "anything" }), {
        status: 422,
      });
      await assert.rejects(lookup("check_seats", { option: 7 }), {
        status: 422,
      });
      await assert.rejects(
        lookup("search_buses", { ...f, date: "2031-02-31" }),
        { status: 422 },
      );
      await browser().request(
        "/assistant/chat",
        { message: question, mode: "local", revision: 0, userId: "other" },
        400,
      );
    },
  );
  await t.test(
    "unconfigured Gemini fails explicitly without a local substitute",
    async () => {
      const b = browser();
      assert.equal((await b.info()).gemini, false);
      await b.request(
        "/assistant/chat",
        { message: question, mode: "gemini", revision: 0 },
        503,
      );
      assert.equal((await b.info()).revision, 0);
    },
  );
  await t.test(
    "live search, aliases, cheapest fare and session isolation",
    async () => {
      const b = browser();
      const ans = await b.ask(question);
      assert.equal(ans.cards[0].fare, 699);
      assert.equal(ans.cards[0].seatsLeft, 36);
      assert.match(ans.summary, /4 of 6/);
      assert.equal((await browser().info()).history.length, 0);
      const refined = await b.ask("AC sleepers under ₹1400 for 2 passengers");
      assert.equal(refined.cards.length, 1);
      assert.equal(refined.cards[0].id, tripId);
      assert.equal(refined.cards[0].groupFare, 2598);
      assert.equal((await b.info()).revision, 2);
      await b.request(
        "/assistant/chat",
        { message: question, mode: "local", revision: 1 },
        409,
      );
      await b.request("/assistant/reset", {});
      assert.equal((await b.info()).history.length, 0);
    },
  );
  await t.test(
    "date bounds, missing city, availability limits and time filtering",
    async () => {
      const search = (args) => lookup("search_buses", args);
      assert.match(
        (await search({ from: f.from })).summary,
        /destination and travel date/,
      );
      assert.match(
        (await search({ ...f, date: "2001-01-01" })).summary,
        /passed/,
      );
      assert.equal((await search({ ...f, maxFare: 698 })).cards.length, 0);
      const morning = await search({
        ...f,
        after: 300,
        before: 720,
        sort: "earliest",
      });
      assert.deepEqual(
        morning.cards.map((c) => c.fare),
        [749, 899],
      );
      assert.equal(
        (await search({ ...f, sort: "fastest" })).cards[0].fare,
        1499,
      );
      assert.equal(
        (
          await search({
            ...f,
            comfort: "ac",
            amenity: "wifi",
            type: "sleeper",
          })
        ).cards.length,
        1,
      );
    },
  );
  await t.test(
    "real holds, expiry, per-seat surcharge and opt-in booking preferences",
    async () => {
      const user = await db.user.create({
        data: {
          email: "eval@example.org",
          name: "Eval",
          passwordHash: "disabled",
        },
      });
      const busId = (await db.trip.findUniqueOrThrow({ where: { id: tripId } }))
        .busId;
      const seat = { busId_label: { busId, label: "1A" } };
      try {
        const b = browser();
        const initial = await b.ask(question + " AC sleeper");
        assert.equal(initial.cards[0].seatsLeft, 24);
        await db.seat.update({ where: seat, data: { extraFare: 50 } });
        const booking = await db.booking.create({
          data: {
            userId: user.id,
            tripId,
            pnr: "EVAL",
            seatLabels: ["1B"],
            totalFare: 1299,
            passengerData: {},
            status: "HELD",
            expiresAt: new Date(Date.now() + 600000),
            reservations: { create: { tripId, seatLabel: "1B" } },
          },
        });
        const check = async () => (await b.ask("Seats on option 1")).cards[0];
        const live = await check();
        assert.equal(live.seatsLeft, 23);
        assert.equal(live.labels.find((s) => s.label === "1A").fare, 1349);
        assert.ok(!live.labels.some((s) => s.label === "1B"));
        await db.booking.update({
          where: { id: booking.id },
          data: { expiresAt: new Date(Date.now() - 1000) },
        });
        assert.equal((await check()).seatsLeft, 24);
        await db.booking.update({
          where: { id: booking.id },
          data: { status: "CONFIRMED" },
        });
        assert.equal((await check()).seatsLeft, 23);
        b.login(user.id);
        assert.equal((await b.info()).history.length, 0);
        assert.equal((await b.ask(question)).cards[0].fare, 699);
        const recommended = await b.ask("Recommend a ride", true);
        assert.equal(recommended.cards[0].id, tripId);
        assert.ok(
          recommended.cards[0].reasons.some((r) => r.includes("past bookings")),
        );
      } finally {
        await db.seat.update({ where: seat, data: { extraFare: 0 } });
        await db.booking.deleteMany({ where: { userId: user.id } });
        await db.user.delete({ where: { id: user.id } });
      }
    },
  );
  await t.test(
    "PostgreSQL policy rank, grounded text, unknown question and invented citation",
    async () => {
      const answer = await lookup("lookup_policy", {
        query: "cancellation fees",
      });
      assert.equal(answer.sources[0].id, "cancellation");
      assert.equal((await retrieve(db, "seat hold expiry"))[0].id, "hold");
      assert.equal((await retrieve(db, "baggage allowance")).length, 0);
      assert.match(
        ground(answer, { citations: ["cancellation"] }).sources[0].passage,
        /10%/,
      );
      assert.throws(() => ground(answer, { citations: ["invented"] }), {
        status: 502,
      });
      assert.equal(ground(answer, { citations: [] }).sources.length, 0);
    },
  );
  await t.test(
    "redaction, bounded provider context, no trip IDs and expired memory",
    async () => {
      const b = browser();
      await b.ask("My email test@example.org, OTP 876541, +91 9876543210");
      const info = await b.info();
      assert.doesNotMatch(JSON.stringify(info), /test@|876541|9876543210/);
      const prompt = contextFor(
        { ...fresh(), ids: [tripId], history: Array(6).fill(info.history[0]) },
        [],
        redact("PNR ABC12345"),
      );
      assert.equal(JSON.parse(prompt).recentTurns.length, 4);
      assert.ok(!prompt.includes(tripId) && !prompt.includes("ABC12345"));
      await db.assistantThread.updateMany({ data: { expiresAt: new Date(1) } });
      assert.equal((await b.info()).revision, 0);
    },
  );
});
