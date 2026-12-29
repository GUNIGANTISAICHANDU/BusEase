# Verification

Run `npm ci` and `npm run db:generate` before testing on a fresh checkout.

- `npm run build` compiles the customer site, admin and operator panels, and API.
- `npm test` checks discount thresholds, cancellation fees, session configuration, origin restrictions and request validation.
- `npm run test:db` adds a temporary PostgreSQL cluster for migrations, seed data, authorization, fleet isolation, concurrent reservations, expiry, cancellation and discounted fares.
- `npm run test:browser` builds the apps, runs the database tests and opens Chrome on temporary local ports. It checks chat, checkout, refunds, admin approval and booking inspection, operator applications, fleet management, trip scheduling and manifests.

The login tests check all six combinations of credentials used at the wrong portal. The Chrome walkthrough opens all three apps in one browser profile and checks that each session survives reloads and sign-outs in the other apps.

The isolated runner creates a fresh database with generated credentials and removes it at shutdown. It does not need a copy of an existing database. All payments and refunds are simulated.
