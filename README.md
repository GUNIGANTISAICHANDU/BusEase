# BusEase

**Your Journey, Made Easy.** A local full-stack bus booking demo with a passenger site, an administration panel and a PostgreSQL API. All charges and refunds are simulated. Use synthetic passenger details.

## Start locally

Use PowerShell in the BusEase root. Install Node 24, npm 11 and PostgreSQL tools first. Set PG_BIN if the bin directory is outside PATH.

```powershell
npm.cmd ci
npm.cmd run db:generate
npm.cmd run db:local
npm.cmd run dev
```

The db:local command starts the project-owned PostgreSQL cluster, applies migrations and seeds tomorrow’s Bengaluru → Hyderabad service at 21:30 IST. The dev command starts the API and both apps. Use the localhost addresses below so the browser origins match.

| App | Address | First steps |
|---|---|---|
| Customer | http://localhost:3000 | Find buses, select seats, register, hold and confirm. Open My bookings to print or cancel |
| Admin | http://localhost:5173 | Provision an account privately using [Database setup](DATABASE_SETUP.md#local-administrator), then manage buses and bookings |
| API | http://localhost:4000/health | Process liveness |

Sessions share a cookie across localhost ports. Use different browser profiles for simultaneous roles or sign out when switching. Stop the apps with Ctrl+C and run `npm.cmd run db:stop` to stop the private database. Data persists between runs.

## Demo schedule and offers

The development seed provisions 44 buses across 10 cities, 26 directional routes and seven IST dates. Repeat `npm.cmd run db:seed` to extend the rolling schedule. Existing departures and bookings are preserved. Search Bengaluru to Hyderabad tomorrow for six options. Times, stops, operators, amenities and fares are synthetic.

Filter by operator, AC, seat type, time, availability or budget. Pick a boarding and drop-off point on the trip page and select one eligible offer before holding seats. The three recent route pairs are stored in the current browser and can be cleared from the home page. Staff can filter Trips by route, operator, registration, status and date.

## Database configuration

See [Database setup](DATABASE_SETUP.md) for an externally managed local database, port selection and administrator provisioning.

## Verification

- `npm.cmd test` builds the API and runs database-independent checks.
- `npm.cmd run test:db` adds a temporary PostgreSQL cluster and integration tests.
- `npm.cmd run test:browser` builds all workspaces and runs the integration and Chrome walkthroughs. Stop the dev servers first.
- `npm.cmd run build` builds all three workspaces.

See [API](API_DOCUMENTATION.md), [features](FEATURE_COMPARISON.md), [tests](TEST_REPORT.md) and [security limits](SECURITY.md).
