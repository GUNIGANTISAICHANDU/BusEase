# Architecture

The Next.js customer app and the two Vite panels call the Fastify API over HTTP. Set NEXT_PUBLIC_API_URL for the customer and VITE_API_URL for the panels at build time. The default is http://localhost:4000.

```mermaid
flowchart LR
 C[Customer Next.js] --> A[Fastify API]
 M[Admin Vite] --> A
 O[Operator Vite] --> A
 A --> P[(BusEase PostgreSQL)]
```

Shared React code under `shared` handles cookie sessions, account forms, ticket views and panel navigation. The API entry point in `services/api/src/server.ts` loads configuration and starts the instance assembled by `app.ts`. Routes are grouped into auth, catalog, bookings and management. The common account guard reloads the user and operator from PostgreSQL. The lifecycle module coordinates reservation writes, expiry and demo refunds.

The API process runs a minute-based cleanup sweep. Reads filter expired holds immediately. New seat claims clean up stale reservations under the same trip lock. PostgreSQL holds the authoritative state, so restarting a process preserves active holds.
