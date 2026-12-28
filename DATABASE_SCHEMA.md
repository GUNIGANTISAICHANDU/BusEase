# Database schema

The source of truth is `services/api/prisma/schema.prisma`. The initial migration under `20261228000000_init` was regenerated from an empty schema before deployment to fresh databases.

- The customer and administrator accounts use CUSTOMER and ADMIN roles. Bus companies have an approval status and own fleet records.
- Operators own buses. Seats are unique per bus and label. Trips link one bus to an origin and destination city with optional stops.
- Bookings belong to a user and trip. The booking stores contact JSON, a unique PNR, seat labels, server-priced fare and lifecycle timestamps.
- Each live seat claim has a SeatReservation row with a unique tripId and seatLabel pair. Expired holds appear free even before cleanup. Writes lock the trip row first. Bus scheduling locks the bus row before testing for overlap.
- HELD can become CONFIRMED, CANCELLED on release, or EXPIRED. CONFIRMED can become CANCELLED. Cancelling a confirmed booking writes the timestamp, reason, fee, refund amount and a single DemoRefund keyed by bookingId. The same transaction frees reservations. No provider transaction occurs.

The forward migration 20261228010000_demo_offers adds nullable Booking.promoCode and Booking.discount with a default of zero. Booking.totalFare is the fare after discount. The contact snapshot also holds selected boarding and drop-off names and timestamps, where applicable.

Dates are stored as UTC instants and displayed in India time. Fares and fees are whole INR. The initial migration is intended for new databases only. An existing deployment with a different migration history would require a reviewed forward migration.
