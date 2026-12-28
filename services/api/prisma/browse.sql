-- Open in pgAdmin under BusEase > Databases > postgres > Query Tool.
-- Select a query and press F5. Run it again to see newly committed rows.

-- Latest sign-ups, without password hashes
SELECT name, email, role, "createdAt" AS registered_utc
FROM public.users
ORDER BY "createdAt" DESC
LIMIT 50;

-- Fleet and seat counts
SELECT b."registrationNo", o.name AS operator, b.model, COUNT(s.id) AS seats
FROM public.buses b
JOIN public.operators o ON o.id = b."operatorId"
LEFT JOIN public.seats s ON s."busId" = b.id
GROUP BY b.id, o.name
ORDER BY o.name, b."registrationNo";

-- Timetable and fares in INR
SELECT t."departureAt" + INTERVAL '5 hours 30 minutes' AS departure_ist,
       origin.name AS origin, destination.name AS destination,
       b."registrationNo", t."baseFare", t.status
FROM public.trips t
JOIN public.buses b ON b.id = t."busId"
JOIN public.cities origin ON origin.id = t."fromCityId"
JOIN public.cities destination ON destination.id = t."toCityId"
ORDER BY t."departureAt", b."registrationNo";

-- Latest holds, confirmed tickets and cancellations
SELECT bk.pnr, u.name AS customer, bk."seatLabels", bk.status,
       bk."totalFare", bk."refundAmount", bk."createdAt" AS created_utc
FROM public.bookings bk
JOIN public.users u ON u.id = bk."userId"
ORDER BY bk."createdAt" DESC
LIMIT 50;
