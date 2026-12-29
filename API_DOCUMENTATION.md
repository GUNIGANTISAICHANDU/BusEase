# BusEase HTTP API

Default base URL is `http://localhost:4000`. Send JSON on POST and use browser `credentials: "include"`. Each app sends an `X-BusEase-Portal` header matching its configured origin. The API rejects mismatches. Clients without an Origin header can select a portal with this header. With neither header, requests use the customer portal.

| Portal header | Default origin | HttpOnly cookie |
|---|---|---|
| CUSTOMER | http://localhost:3000 | `busease_customer` |
| ADMIN | http://localhost:5173 | `busease_admin` |
| OPERATOR | http://localhost:5174 | `busease_operator` |

Responses use JSON. A failed request returns a `message`. Expect 400 for validation errors, 401 when signed out, 403 for denied roles/origins, 404 for missing or out-of-scope records, 409 for conflicts and 429 for throttled account requests.

## Accounts and search

| Method and route | Input or result |
|---|---|
| GET /health | Process liveness only |
| GET /cities | Sorted cities |
| GET /offers | Demo codes, minimum fares, percentage and maximum discount in whole rupees |
| GET /buses/routes?date=YYYY-MM-DD | Scheduled routes on the IST day with service counts and starting fares |
| GET /buses/search?from=Bengaluru&to=Hyderabad&date=YYYY-MM-DD | Upcoming trips by name or slug and IST date, base fare and available count |
| GET /buses/trips/:id | Trip, stops and seats with final fare. BOOKED covers live holds and confirmed seats |
| POST /auth/register | Customer site only. Supply name, email and password to register and sign in |
| POST /auth/operator-application | Operator portal only. Supply name, email, password and company to start a pending operator session |
| POST /auth/login | Supply email and password. An account from another portal returns 401 and leaves existing sessions intact |
| GET /auth/me | Current portal's profile, role and linked operator status |
| POST /auth/logout | Empty JSON object. Clears only the current portal's cookie |

Passwords need 10 or more characters, up to 72 UTF-8 bytes. Public registration rejects extra fields such as role and operatorId.

## Seat and ticket operations

Both POST /bookings/holds and POST /demo/bookings accept a signed-in customer and the following shape. The former starts a hold and the latter confirms immediately. Both return 201 with a booking. The account comes from the session. The contact below is the lead passenger for the selected seats.

```json
{
  "tripId": "use-a-trip-id-from-search",
  "seatLabels": ["1A", "1B"],
  "name": "Sample Rider",
  "email": "rider@example.org",
  "phone": "9000000000"
}
```

| Method and route | Permission and behavior |
|---|---|
| GET /bookings | Customer history including expired holds |
| GET /bookings/:id | Customer owner or admin. Ticket details and any demo refund |
| POST /bookings/:id/confirm | Owner only. Converts an active hold to confirmed with a DEMO reference |
| POST /bookings/:id/release | Owner or admin. Releases an active hold without a refund |
| GET /bookings/:id/quote | Owner or admin. Returns cancellationFee and refundAmount in whole rupees |
| POST /bookings/:id/cancel | Owner or admin. Supply reason of 2–250 characters. Cancels once and returns a demo refund |

Both creation endpoints optionally accept boardId and dropId from the trip stops, and promoCode from /offers. The server checks stop identity, kind and order. Omitted stops default to the first boarding point and last drop-off when available. The ticket snapshots the selected names and times in passengerData. The server prices seats before applying one eligible offer and saves the code, discount and net fare. Percentage discounts round down to whole rupees. Refund calculations use the net fare.

Select one to six distinct seats. One active hold per customer per trip lasts up to ten minutes or departure, whichever comes first. Confirm, release and cancel must occur before the service's first departure. The demo cancellation fee is 10% rounded up to the next rupee. No payment data or money movement is involved.

## Management

| Admin-only route | Behavior |
|---|---|
| GET /admin/overview | customers, pending applications, buses, upcoming trips and confirmed booking count |
| GET /admin/operators | Operators with review status |
| POST /admin/operators/:id/status | Accepts status APPROVED or REJECTED for a pending application |
| GET /admin/bookings | All booking records with ticket details |

Use either `/admin` or `/operator` before these paths. Approved operators are restricted to their own fleet. Admins can work across fleets.

| Method and suffix | Input or result |
|---|---|
| GET /buses | Buses with operator and seat count |
| POST /buses | registrationNo, model, rows (1–20), isAc, isSleeper. Only admins supply operatorId. Creates a 2+1 seat map |
| GET /trips | Trips with bus and cities |
| POST /trips | busId, fromCityId, toCityId, baseFare (1–100000 rupees), departureAt and arrivalAt as ISO timestamps with offsets. Overlaps are rejected |
| GET /trips/:id/manifest | Confirmed booking PNRs, seat labels and lead passenger contacts |
| POST /trips/:id/cancel | Cancels a future scheduled trip, expires holds and issues full demo refunds |

Send `{}` for actions without named fields. List endpoints return complete lists for this local demo.
