# BusEase

**Your Journey, Made Easy.** A local bus booking demo with a passenger site, admin and operator panels, and a PostgreSQL API. All charges and refunds are simulated. Use synthetic passenger details.

## Start locally

Use PowerShell in the BusEase root. Install Node 24, npm 11 and PostgreSQL tools first. Set PG_BIN if the bin directory is outside PATH.

```powershell
npm.cmd ci
npm.cmd run db:generate
npm.cmd run db:local
npm.cmd run dev
```

The db:local command starts the project-owned PostgreSQL cluster, applies migrations and seeds tomorrow’s Bengaluru → Hyderabad service at 21:30 IST. The dev command starts the API and all three apps. With the default API settings, the development sites redirect 127.0.0.1 to localhost so browser sessions work across the apps.

| App | Address | First steps |
|---|---|---|
| Customer | http://localhost:3000 | Find buses, select seats, register, hold and confirm. Open My bookings to print or cancel |
| Admin | http://localhost:5173 | [Create an administrator](DATABASE_SETUP.md#local-administrator), review operator applications and manage bookings |
| Operator | http://localhost:5174 | Apply as an operator. After admin approval, refresh your status, add a bus and schedule a trip |
| API | http://localhost:4000/health | Process liveness |

You can keep all three apps open in the same browser. Sign in with a different account for each role. Each email belongs to one account. Signing out of one app leaves the other two signed in. After upgrading from the shared session, sign in once in each app.

Stop the apps with Ctrl+C and run `npm.cmd run db:stop` to stop the private database. Data persists between runs.

## Staff workspaces

**Overview** shows upcoming departures in Indian Standard Time. Select a day on the chart to narrow the list below it. Select a departure to open the passenger manifest. Administrators can open pending applications and confirmed bookings directly from their counts.

In **Trips**, choose **Schedule again** to reuse a bus, route, duration and fare. BusEase suggests the next available date at the same departure time. Review the details and select **Save** to create the trip. Close the draft to discard it.

## Demo schedule and offers

The development seed provisions 44 buses across 10 cities, 26 directional routes and seven IST dates. Repeat `npm.cmd run db:seed` to extend the rolling schedule. Existing departures and bookings are preserved. Search Bengaluru to Hyderabad tomorrow for six options. Times, stops, operators, amenities and fares are synthetic.

Filter by operator, AC, seat type, time, availability or budget. Pick a boarding and drop-off point on the trip page and select one eligible offer before holding seats. The three recent route pairs are stored in the current browser and can be cleared from the home page. Staff can filter Trips by route, operator, registration, status and date.

## Database configuration

See [Database setup](DATABASE_SETUP.md) for an externally managed local database, port selection and administrator provisioning.

## BusEase AI Travel Assistant

Open **Ask BusEase** on the customer site. On mobile, tap the sparkle button. Try this conversation against the demo schedule.

1. “Find the cheapest bus from Bangalore to Hyderabad tomorrow.”
2. “Only AC sleepers under ₹1,400 per person for two passengers.”
3. “Which seats are free on option 1?”
4. “How much do I lose if I cancel my confirmed ticket?”

The chat displays up to four options, reasons for the ranking, the time of the availability check in IST and links to the existing seat selection screen. Signing in lets you opt into ranking by the AC and sleeper preferences in your last six confirmed bookings. Explicit price, duration or departure sorting takes priority. Schedules are live reads of this BusEase database. The included demo schedule is synthetic.

### Enable Gemini

After the local database setup creates `services/api/.env`, get a [Gemini API key from Google AI Studio](https://aistudio.google.com/apikey). From the project root, use the hidden terminal prompt.

```powershell
npm.cmd run ai:key
npm.cmd run eval:ai
npm.cmd run dev
```

If the project is already running, restart the API after saving the key. For an existing installation, stop the apps, run `npm.cmd ci`, `npm.cmd run db:generate` and `npm.cmd run db:migrate` first. The migration creates the memory table and inserts eight policy documents without changing existing bookings. Run `npm.cmd run db:seed` if the demo dates have expired.

- Supply `GEMINI_API_KEY` only to the Fastify service, through the ignored `services/api/.env` file or a server secret manager. The helper preserves the existing database and JWT settings. Never put a key in chat, a browser variable or Git. Restrict the key to the Gemini API and review your quota in Google AI Studio.
- `GEMINI_MODEL` defaults to [gemini-3.1-flash-lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite). Use a model supporting function calling and JSON schema outputs. The provider may charge for requests. Each turn uses one planning call, with one additional call when a policy lookup retrieves evidence.
- **Local search** uses a limited parser for city names, IST dates, budgets, seat types and common policy keywords. It works with PostgreSQL even without a key. A failed Gemini request reports an error. Switching to local search is explicit.

### Architecture and grounding

```mermaid
flowchart TD
  UI[Next.js customer chat] --> API[Fastify session and input validation]
  API --> Context[IST dates, city names, filters and recent turns]
  Context --> Planner[Gemini function calling]
  API --> Local[Local search parser]
  Planner --> Validate[Zod tool allowlist]
  Local --> Validate
  Validate --> Inventory[Search buses or recheck seats]
  Validate --> Rules[Policy retrieval]
  Validate --> Guide[Clarify or decline]
  Inventory --> PG[(PostgreSQL via Prisma)]
  PG --> Cards[Verified trip cards]
  Rules --> FTS[(PostgreSQL full-text search)]
  FTS --> Select[Gemini citation selection in AI mode]
  Select --> Evidence[Validate IDs and quote stored passages]
  Cards --> Result[Typed chat response]
  Evidence --> Result
  Guide --> Result
  Result --> UI
```

| Component | Implementation |
|---|---|
| [Planner](services/api/src/assistant/gemini.ts) | The system prompt defines scope, date handling, fare units, missing fields and unsafe actions. The [Google Gen AI SDK](https://ai.google.dev/gemini-api/docs/function-calling) must return one allowed call. Context includes today and tomorrow in IST, available cities, current filters, result numbers and up to four recent redacted questions. |
| [Tools](services/api/src/assistant/tools.ts) | `search_buses`, `check_seats`, `lookup_policy` and `guide` accept strict schemas. There is no arbitrary SQL, booking, payment or cancellation tool. The server builds summaries, links and prices from validated outputs. |
| [Availability and recommendations](services/api/src/assistant/inventory.ts) | A repeatable-read transaction checks scheduled future departures, approved fleets, confirmed reservations and unexpired holds. Per-seat fares include surcharges. The group estimate sums the cheapest available seats before promotions and does not guarantee adjacency. Booking and seat selection recheck inventory. |
| [Policy RAG](services/api/prisma/migrations/20261228020000_travel_assistant/migration.sql) | PostgreSQL ranks up to four passages using weighted English full-text search. Gemini selects up to two IDs using [structured output](https://ai.google.dev/gemini-api/docs/structured-output). Only matching source passages and titles are displayed. Empty evidence triggers an abstention. Update the corpus with a migration when rules change. |
| [Conversation memory](services/api/src/assistant/index.ts) | An HttpOnly cookie and the account identity determine a keyed thread ID. PostgreSQL holds filters, result IDs and up to six redacted questions and response summaries. A revision check rejects stale writes. Threads expire after 24 hours of inactivity, with hourly cleanup while the API runs. Clear the current thread with the reset button. |
| [Customer interface](apps/customer/src/app/travel-assistant.tsx) | A responsive keyboard-accessible dialog renders plain text, trip cards, policy evidence and an explicit mode indicator. Earlier turns retain summaries. Ask for a fresh check to see current seat data. |

The API exposes `GET /assistant` for session state, `POST /assistant/chat` for a message, mode, revision and optional personalization flag, and `POST /assistant/reset` to clear the thread. The service limits requests to 15 chat attempts per IP per minute per process. Chat messages are capped at 650 characters. In Gemini mode, message text and recent context go to Google, including relevant prior local turns. The server masks common sensitive patterns on a best-effort basis. Never enter private passenger, payment or login details. Account identifiers, credentials and booking records are excluded from model context. Preference scoring runs locally.

### Evaluation results

Builds, unit tests, database tests and Chrome walkthroughs ran on 29 December 2026 with Node.js, PostgreSQL 19 and Chrome. Counts exclude the test runner’s parent suites.

| Check | Result |
|---|---|
| Production builds and customer ESLint | Passed |
| API unit tests | 5 of 5 passed |
| [Assistant database tests](services/api/test/assistant.mjs) | 7 of 7 passed |
| API integration tests | 7 of 7 passed, including separate sessions, approval, fleet isolation and trip refunds |
| Chrome walkthroughs | 5 of 5 passed, including independent sign-in, reload and logout for all three roles in one browser profile |
| [Live Gemini evaluation](services/api/test/evaluate.mjs) | **Unscored.** The key was unavailable. The command stopped before calling Google. Zero of eight prompts ran. |

A fresh test database had 308 seeded departures. For tomorrow’s Bengaluru to Hyderabad route, the search found six matches starting at ₹699. An AC sleeper for two came to ₹2,598 before offers. A live hold reduced availability from 24 to 23 seats. Expiry restored it to 24 and a confirmed booking reduced it to 23. The test also verified a ₹50 seat surcharge, rejection of a fabricated citation and isolation between sessions. These checks exercise database behavior independently of model accuracy.

Run `npm.cmd run eval:ai` with credentials for the live assessment. It starts an isolated database, sends synthetic prompts through the same Fastify endpoint in Gemini mode, and checks route and fare selection, a two-person follow-up, availability, two policy citations, an unsupported baggage question, a booking request and an instruction override. The runner reports per-case latency, selected tools and totals. It exits unsuccessfully for missing credentials, errors, incomplete runs or failed assertions. Regular tests disable Gemini. No model output is replayed.

## Verification

- `npm.cmd test` builds the API and runs database-independent checks.
- `npm.cmd run test:db` adds a temporary PostgreSQL cluster and integration tests.
- `npm.cmd run test:browser` builds all workspaces and runs the integration and Chrome walkthroughs. Tests use temporary loopback ports.
- `npm.cmd run build` builds all four workspaces.

See [API](API_DOCUMENTATION.md), [features](FEATURE_COMPARISON.md), [tests](TEST_REPORT.md) and [security limits](SECURITY.md).
