import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { buildApp } from "../dist/app.js";
import { quote } from "../dist/lifecycle.js";
import { price } from "../dist/offers.js";

test("offer caps, thresholds and flat amounts", () => {
  assert.equal(price(799, "EASY10").discount, 79);
  assert.equal(price(2200, "EASY10").discount, 150);
  assert.equal(price(1800, "TOGETHER").totalFare, 1600);
  assert.equal(price(299, "HOP50").totalFare, 249);
  assert.throws(() => price(298, "HOP50"));
});

test("demo fee rounds up, cancelled trips fully refunded", () => {
  assert.deepEqual(quote(1299), { cancellationFee: 130, refundAmount: 1169 });
  assert.deepEqual(quote(1299, true), {
    cancellationFee: 0,
    refundAmount: 1299,
  });
});
test("startup rejects missing and example secrets", async () => {
  delete process.env.JWT_SECRET;
  await assert.rejects(buildApp(), /JWT_SECRET/);
  process.env.JWT_SECRET = "replace-with-at-least-32-random-characters";
  await assert.rejects(buildApp(), /JWT_SECRET/);
});
test("guards and validation run before queries", async (t) => {
  process.env.JWT_SECRET = randomBytes(48).toString("hex");
  const app = await buildApp(undefined, false);
  t.after(() => app.close());
  for (const url of [
    "/auth/me",
    "/admin/operators",
    "/operator/buses",
    "/bookings",
  ]) {
    assert.equal(
      (
        await app.inject({
          url,
          headers: { cookie: "busease_customer=invalid" },
        })
      ).statusCode,
      401,
    );
  }
  assert.equal(
    (await app.inject("/buses/search?from=A&to=B&date=2027-02-30")).statusCode,
    400,
  );
  const post = (url, payload, headers) =>
    app.inject({ url, method: "POST", payload, headers });
  assert.equal(
    (await post("/auth/logout", {}, { origin: "https://unauthorized.invalid" }))
      .statusCode,
    403,
  );
  assert.equal(
    (
      await post("/auth/register", {
        role: "ADMIN",
        email: "x@example.org",
        name: "JD",
        password: "long-enough",
      })
    ).statusCode,
    400,
  );
  assert.equal((await post("/demo/bookings", {})).statusCode, 401);
});

test("portal selection cannot override the browser origin or token audience", async (t) => {
  process.env.JWT_SECRET = randomBytes(48).toString("hex");
  const app = await buildApp(undefined, false);
  t.after(() => app.close());
  await app.ready();
  const origin = process.env.CUSTOMER_ORIGIN ?? "http://localhost:3000";
  const adminToken = app.jwt.sign({ sub: "admin", aud: "ADMIN" });
  const legacy = app.jwt.sign({ sub: "old" });
  for (const cookie of [
    "busease_admin=" + adminToken,
    "busease_customer=" + adminToken,
    "busease_customer=" + legacy,
    "busease=" + legacy,
  ]) {
    const res = await app.inject({
      url: "/auth/me",
      headers: { origin, cookie },
    });
    assert.equal(res.statusCode, 401);
  }
  for (const url of [
    "/auth/logout",
    "/auth/login",
    "/auth/operator-application",
  ]) {
    const res = await app.inject({
      method: "POST",
      url,
      payload: {},
      headers: { origin, "x-busease-portal": "ADMIN" },
    });
    assert.equal(res.statusCode, 403);
    assert.equal(res.cookies.length, 0);
  }
  for (const [portal, url] of [
    ["ADMIN", "/auth/register"],
    ["OPERATOR", "/auth/register"],
    ["CUSTOMER", "/auth/operator-application"],
  ]) {
    const res = await app.inject({
      method: "POST",
      url,
      payload: {},
      headers: { "x-busease-portal": portal },
    });
    assert.equal(res.statusCode, 403);
  }
});
