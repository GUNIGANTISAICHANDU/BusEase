import "./guard.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../dist/app.js";
import { sweep } from "../dist/lifecycle.js";
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";

test("isolated BusEase API", async (t) => {
  const db = new PrismaClient();
  const app = await buildApp(db, false);
  t.after(() => app.close());
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  assert.equal((await (await fetch(address + "/health")).json()).status, "ok");
  const password = randomBytes(20).toString("hex");
  function client(portal = "CUSTOMER", cookies = new Map()) {
    return async (url, payload, status = 200) => {
      const cookie = [...cookies].map(([k, v]) => k + "=" + v).join("; ");
      const res = await app.inject({
        url,
        method: payload ? "POST" : "GET",
        headers: { cookie, "x-busease-portal": portal },
        payload,
      });
      assert.equal(
        res.statusCode,
        status,
        url + " " + res.statusCode + " " + res.json().message,
      );
      if (status >= 400) assert.equal(res.cookies.length, 0);
      for (const session of res.cookies) {
        assert.ok(session.httpOnly);
        assert.equal(session.sameSite, "Lax");
        assert.equal(session.name, "busease_" + portal.toLowerCase());
        if (session.value) cookies.set(session.name, session.value);
        else cookies.delete(session.name);
      }
      assert.ok(!res.body.includes("passwordHash"));
      return res.json();
    };
  }
  const admin = client("ADMIN"),
    op = client("OPERATOR"),
    other = client("OPERATOR"),
    alice = client(),
    bob = client();
  const profile = (name) => ({ email: name + "@example.org", name, password });
  const { cities } = await alice("/cities");
  assert.equal(cities.length, 10);
  const day = new Date(Date.now() + 86400000 + 19800000)
    .toISOString()
    .slice(0, 10);
  const seed = await db.trip.findUniqueOrThrow({
    where: { id: "demo-" + day },
  });
  const search = "/buses/search?from=Bengaluru&to=hyderabad&date=" + day;
  const inventory = await alice(search);
  assert.equal(inventory.trips.length, 6);
  assert.equal(inventory.trips.find((b) => b.id === seed.id).seatsLeft, 24);
  assert.equal((await alice("/buses/routes?date=" + day)).routes.length, 26);
  assert.equal(await db.trip.count(), 308);

  await t.test(
    "cookie session, logout, pending and approved roles",
    async () => {
      await admin("/auth/login", {
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
      });
      await alice("/auth/register", profile("alice"), 201);
      await bob("/auth/register", profile("bob"), 201);
      await bob("/auth/logout", {});
      await bob("/auth/me", undefined, 401);
      await bob(
        "/auth/login",
        { email: profile("bob").email, password: "incorrect-password" },
        401,
      );
      await bob("/auth/login", { email: profile("bob").email, password });
      await alice("/admin/overview", undefined, 403);
      await alice("/operator/trips", undefined, 403);
      for (const [name, actor] of [
        ["First", op],
        ["Second", other],
      ]) {
        const { user } = await actor(
          "/auth/operator-application",
          { ...profile(name), company: name + " Tours" },
          201,
        );
        await actor("/operator/buses", undefined, 403);
        await admin("/admin/operators/" + user.operatorId + "/status", {
          status: "APPROVED",
        });
        assert.equal(
          (await actor("/auth/me")).user.operator.status,
          "APPROVED",
        );
      }
      assert.equal((await admin("/admin/overview")).customers, 2);
      const rejected = client("OPERATOR");
      const { user } = await rejected(
        "/auth/operator-application",
        { ...profile("Third"), company: "Third Tours" },
        201,
      );
      await admin("/admin/operators/" + user.operatorId + "/status", {
        status: "REJECTED",
      });
      await rejected("/operator/buses", undefined, 403);
      await admin(
        "/admin/operators/" + user.operatorId + "/status",
        { status: "APPROVED" },
        404,
      );
    },
  );

  await t.test(
    "one browser keeps three independent portal sessions",
    async () => {
      const cookies = new Map();
      const credentials = {
        ADMIN: {
          email: process.env.ADMIN_EMAIL,
          password: process.env.ADMIN_PASSWORD,
        },
        CUSTOMER: { email: "alice@example.org", password },
        OPERATOR: { email: "first@example.org", password },
      };
      const roles = Object.keys(credentials);
      for (const role of roles) {
        const { user } = await client(role, cookies)(
          "/auth/login",
          credentials[role],
        );
        assert.equal(user.role, role);
      }
      assert.equal(cookies.size, 3);
      for (const role of roles) {
        const send = client(role, cookies);
        for (const otherRole of roles.filter((r) => r !== role))
          await send("/auth/login", credentials[otherRole], 401);
        assert.equal(
          (await send("/auth/me")).user.email,
          credentials[role].email,
        );
      }
      const customer = client("CUSTOMER", cookies);
      await customer("/admin/bookings", undefined, 403);
      await customer("/operator/trips", undefined, 403);
      await client("ADMIN", cookies)("/bookings", undefined, 403);
      await client("OPERATOR", cookies)("/assistant", undefined, 403);
      for (const role of roles) {
        await client(role, cookies)("/auth/logout", {});
        for (const current of roles) {
          const active = cookies.has("busease_" + current.toLowerCase());
          const result = await client(current, cookies)(
            "/auth/me",
            undefined,
            active ? 200 : 401,
          );
          if (active) assert.equal(result.user.role, current);
        }
      }
      assert.equal(cookies.size, 0);
    },
  );

  await t.test(
    "administrator fleet creation and IST departure boundaries",
    async () => {
      const operatorId = (await admin("/admin/operators")).operators.find(
        (o) => o.email === "demo.operator@busease.local",
      ).id;
      const { bus } = await admin(
        "/admin/buses",
        {
          operatorId,
          registrationNo: "ZZ-9876",
          model: "Night service",
          isAc: false,
          isSleeper: true,
          rows: 1,
        },
        201,
      );
      const date = new Date(Date.now() + 86400000 * 10)
        .toISOString()
        .slice(0, 10);
      const schedule = {
        busId: bus.id,
        fromCityId: cities[0].id,
        toCityId: cities[1].id,
        baseFare: 799,
        departureAt: date + "T00:01:00+05:30",
        arrivalAt: date + "T03:00:00+05:30",
      };
      const { trip } = await admin("/admin/trips", schedule, 201);
      const path =
        "/buses/search?from=" +
        cities[0].slug +
        "&to=" +
        cities[1].slug +
        "&date=";
      assert.equal((await alice(path + date)).trips[0].id, trip.id);
      assert.equal(
        (await alice(path + trip.departureAt.slice(0, 10))).count,
        0,
      );
      await admin("/admin/trips/" + trip.id + "/cancel", {});
    },
  );
  const passenger = {
    name: "Sample Rider",
    phone: "9000000000",
    email: "bob@example.org",
  };
  const order = { ...passenger, tripId: seed.id, seatLabels: ["1A"] };
  await t.test(
    "atomic competing holds, ownership, quote, cancellation race and resale",
    async () => {
      await alice(
        "/bookings/holds",
        { ...order, seatLabels: ["1A", "1A"] },
        400,
      );
      await alice("/bookings/holds", { ...order, seatLabels: ["9Z"] }, 400);
      const results = await Promise.allSettled([
        alice("/bookings/holds", order, 201),
        bob("/bookings/holds", order, 201),
      ]);
      const index = results.findIndex((r) => r.status === "fulfilled");
      assert.notEqual(index, -1);
      assert.equal(results[1 - index].reason.actual, 409);
      const [owner, stranger] = index ? [bob, alice] : [alice, bob];
      const path = "/bookings/" + results[index].value.booking.id;
      assert.equal(
        (await owner(search)).trips.find((b) => b.id === seed.id).seatsLeft,
        23,
      );
      await stranger(path, undefined, 404);
      await stranger(path + "/confirm", {}, 404);
      await admin(path + "/confirm", {}, 403);
      await owner(path + "/confirm", {});
      await owner(path + "/confirm", {}, 409);
      await stranger(path + "/quote", undefined, 404);
      await stranger(path + "/cancel", { reason: "No" }, 404);
      assert.equal((await admin(path + "/quote")).refundAmount, 1169);
      const requests = await Promise.allSettled([
        owner(path + "/cancel", { reason: "Plans changed" }),
        admin(path + "/cancel", { reason: "Requested" }),
      ]);
      assert.equal(requests.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(
        requests.find((r) => r.status === "rejected").reason.actual,
        409,
      );
      assert.equal((await owner(path)).booking.refund.amount, 1169);
      assert.equal(await db.demoRefund.count(), 1);
      assert.equal(await db.seatReservation.count(), 0);
      await stranger("/demo/bookings", order, 201);
      await owner("/demo/bookings", order, 409);
      assert.equal(
        (await owner("/buses/trips/" + seed.id)).seats[0].status,
        "BOOKED",
      );
    },
  );
  await t.test(
    "expiry, immediate reuse, release and background cleanup",
    async () => {
      const body = { ...order, seatLabels: ["1B"] };
      const hold = async () =>
        (await alice("/bookings/holds", body, 201)).booking;
      const expire = (id) =>
        db.booking.update({
          where: { id },
          data: { expiresAt: new Date(Date.now() - 1000) },
        });
      const first = await hold();
      await expire(first.id);
      await alice("/bookings/" + first.id + "/confirm", {}, 409);
      assert.equal(
        (await alice("/buses/trips/" + seed.id)).seats[1].status,
        "AVAILABLE",
      );
      const next = await hold();
      await alice("/bookings/" + next.id + "/release", {});
      await expire((await hold()).id);
      await sweep(db);
      assert.equal(
        await db.seatReservation.count({ where: { seatLabel: "1B" } }),
        0,
      );
    },
  );

  await t.test(
    "discount validation, selected stops and refund on discounted price",
    async () => {
      const { trip } = await alice("/buses/trips/" + seed.id);
      const body = { ...order, seatLabels: ["2A"] };
      await alice("/demo/bookings", { ...body, promoCode: "TOGETHER" }, 400);
      await alice("/demo/bookings", { ...body, promoCode: "INVALID" }, 400);
      await alice(
        "/demo/bookings",
        { ...body, boardId: trip.stops[2].id },
        400,
      );
      await alice("/demo/bookings", { ...body, discount: 500 }, 400);
      const { booking } = await alice(
        "/demo/bookings",
        {
          ...body,
          promoCode: "easy10",
          boardId: trip.stops[1].id,
          dropId: trip.stops[2].id,
        },
        201,
      );
      assert.equal(booking.passengerData.board.name, "Hebbal");
      assert.equal(booking.passengerData.drop.name, "Ameerpet");
      assert.equal(booking.discount, 129);
      assert.equal(booking.totalFare, 1170);
      assert.equal(
        (await alice("/bookings/" + booking.id + "/quote")).refundAmount,
        1053,
      );
    },
  );
  await t.test(
    "tenant-scoped fleet, trip scheduling, manifests and trip refunds",
    async () => {
      const input = {
        model: "Express",
        registrationNo: "BE-1234",
        rows: 4,
        isAc: true,
        isSleeper: false,
      };
      const { bus } = await op("/operator/buses", input, 201);
      assert.equal(bus._count.seats, 12);
      assert.equal((await other("/operator/buses")).buses.length, 0);
      await other(
        "/operator/buses",
        { ...input, operatorId: bus.operatorId },
        400,
      );
      const data = {
        busId: bus.id,
        fromCityId: cities[0].id,
        toCityId: cities[1].id,
        baseFare: 500,
        departureAt: new Date(Date.now() + 86400000).toISOString(),
        arrivalAt: new Date(Date.now() + 100000000).toISOString(),
      };
      await other("/operator/trips", data, 404);
      const { trip } = await op("/operator/trips", data, 201);
      await admin("/admin/trips", data, 409);
      const path = "/operator/trips/" + trip.id;
      await other(path + "/manifest", undefined, 404);
      await other(path + "/cancel", {}, 404);
      assert.equal((await other("/operator/trips")).trips.length, 0);
      const { booking } = await alice(
        "/demo/bookings",
        { ...order, tripId: trip.id },
        201,
      );
      await bob(
        "/bookings/holds",
        { ...order, tripId: trip.id, seatLabels: ["1B"] },
        201,
      );
      assert.equal((await op(path + "/manifest")).passengers.length, 1);
      await op("/bookings/" + booking.id, undefined, 403);
      await op(path + "/cancel", {});
      assert.equal(
        (await alice("/bookings/" + booking.id)).booking.refund.amount,
        500,
      );
      assert.equal(
        await db.seatReservation.count({ where: { tripId: trip.id } }),
        0,
      );
      await alice("/demo/bookings", { ...order, tripId: trip.id }, 404);
    },
  );
});
