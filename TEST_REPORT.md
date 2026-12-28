# Verification

Run `npm ci` and `npm run db:generate` before testing on a fresh checkout.

- `npm run build` compiles the customer site, admin panel and API.
- `npm test` checks discount thresholds, cancellation fees, session configuration, origin restrictions and request validation.
- `npm run test:db` adds a temporary PostgreSQL cluster for migrations, seed data, authorization, concurrent reservations, expiry, cancellation and discounted fares.
- `npm run test:browser` exercises the customer checkout and admin booking inspection in installed Chrome. Use the default localhost ports and stop the development apps first.

The isolated runner creates a fresh database with generated credentials and removes it at shutdown. It does not need a copy of an existing database. All payments and refunds are simulated.
