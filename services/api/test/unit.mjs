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
      (await app.inject({ url, headers: { cookie: "busease=invalid" } }))
        .statusCode,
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
