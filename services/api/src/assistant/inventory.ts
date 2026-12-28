import type { PrismaClient } from "@prisma/client";
import { active } from "../lifecycle.js";
import { nowIST, type Card, type Filters } from "./contract.js";

export type Preference = { ac: boolean; sleeper: boolean };
export async function recentPreferences(
  db: PrismaClient,
  userId: string,
): Promise<Preference | undefined> {
  const rows = await db.booking.findMany({
    where: { userId, status: "CONFIRMED" },
    orderBy: { createdAt: "desc" },
    take: 6,
    select: {
      trip: { select: { bus: { select: { isAc: true, isSleeper: true } } } },
    },
  });
  if (!rows.length) return;
  const buses = rows.map((b) => b.trip.bus);
  return {
    ac: buses.filter((b) => b.isAc).length >= rows.length / 2,
    sleeper: buses.filter((b) => b.isSleeper).length >= rows.length / 2,
  };
}

function score(bus: { isAc: boolean; isSleeper: boolean }, pref?: Preference) {
  return pref
    ? Number(pref.ac === bus.isAc) + Number(pref.sleeper === bus.isSleeper)
    : 0;
}
export async function inventory(
  db: PrismaClient,
  f: Filters,
  pref?: Preference,
  tripId?: string,
) {
  const now = new Date();
  const start = new Date(f.date + "T00:00:00+05:30");
  const earliest = new Date(+start + 60000 * (f.after ?? 0));
  const end = new Date(+start + 60000 * (f.before ?? 1440));
  const passengers = f.passengers ?? 1;
  // One snapshot for schedules, prices and reservations. No names or contacts from bookings.
  const rows = await db.$transaction(
    async (tx) => {
      const trips = await tx.trip.findMany({
        where: {
          ...(tripId
            ? { id: tripId }
            : {
                fromCity: { name: f.from },
                toCity: { name: f.to },
                departureAt: { gte: earliest, gt: now, lt: end },
              }),
          status: "SCHEDULED",
          bus: {
            operator: { status: "APPROVED" },
            ...(!tripId && f.comfort && f.comfort !== "any"
              ? { isAc: f.comfort === "ac" }
              : {}),
            ...(!tripId && f.type && f.type !== "any"
              ? { isSleeper: f.type === "sleeper" }
              : {}),
          },
        },
        select: {
          id: true,
          baseFare: true,
          departureAt: true,
          arrivalAt: true,
          fromCity: { select: { name: true } },
          toCity: { select: { name: true } },
          bus: {
            select: {
              model: true,
              isAc: true,
              isSleeper: true,
              amenities: true,
              operator: { select: { name: true } },
              seats: {
                select: { label: true, extraFare: true },
                orderBy: [{ row: "asc" }, { col: "asc" }],
              },
            },
          },
        },
        orderBy: [{ departureAt: "asc" }, { id: "asc" }],
      });
      const locks = await tx.seatReservation.findMany({
        where: { tripId: { in: trips.map((t) => t.id) }, booking: active(now) },
        select: { tripId: true, seatLabel: true },
      });
      const blocked = new Set(locks.map((l) => l.tripId + ":" + l.seatLabel));
      return trips.map((t) => ({
        t,
        available: t.bus.seats
          .filter((s) => !blocked.has(t.id + ":" + s.label))
          .map((s) => ({ label: s.label, fare: t.baseFare + s.extraFare })),
      }));
    },
    { isolationLevel: "RepeatableRead" },
  );
  const matches: { card: Card; affinity: number; duration: number }[] = [];
  for (const { t, available } of rows) {
    if (t.departureAt <= now) continue;
    if (
      !tripId &&
      f.amenity &&
      f.amenity !== "any" &&
      !t.bus.amenities
        .join(" ")
        .toLowerCase()
        .replace(/[^a-z]/g, "")
        .includes(f.amenity)
    )
      continue;
    const fares = available.map((s) => s.fare).sort((a, b) => a - b);
    if (
      !tripId &&
      (fares.length < passengers ||
        (f.maxFare && fares[passengers - 1] > f.maxFare))
    )
      continue;
    const reasons: string[] = [];
    if (pref?.ac === t.bus.isAc)
      reasons.push(
        t.bus.isAc ? "AC like past bookings" : "Non-AC like past bookings",
      );
    if (pref?.sleeper === t.bus.isSleeper)
      reasons.push(
        t.bus.isSleeper
          ? "Sleeper like past bookings"
          : "Seater like past bookings",
      );
    const card: Card = {
      id: t.id,
      operator: t.bus.operator.name,
      model: t.bus.model,
      from: t.fromCity.name,
      to: t.toCity.name,
      departureAt: t.departureAt.toISOString(),
      arrivalAt: t.arrivalAt.toISOString(),
      seatsLeft: fares.length,
      amenities: t.bus.amenities,
      fare: fares[0] ?? null,
      maxFare: fares.at(-1) ?? null,
      passengers,
      groupFare:
        fares.length >= passengers
          ? fares.slice(0, passengers).reduce((sum, n) => sum + n, 0)
          : null,
      reasons,
      ...(tripId ? { labels: available } : {}),
    };
    matches.push({
      card,
      affinity: score(t.bus, pref),
      duration: +t.arrivalAt - +t.departureAt,
    });
  }
  const cost = (m: (typeof matches)[number]) => m.card.groupFare ?? Infinity;
  matches.sort((a, b) => {
    if (f.sort === "earliest")
      return a.card.departureAt.localeCompare(b.card.departureAt);
    if (f.sort === "fastest")
      return a.duration - b.duration || cost(a) - cost(b);
    if (f.sort !== "price" && a.affinity !== b.affinity)
      return b.affinity - a.affinity;
    return cost(a) - cost(b) || a.duration - b.duration;
  });
  if (matches.length > 1) {
    const cheapest = Math.min(...matches.map(cost)),
      fastest = Math.min(...matches.map((m) => m.duration));
    for (const m of matches) {
      if (cost(m) === cheapest) m.card.reasons.push("Lowest fare");
      if (m.duration === fastest) m.card.reasons.push("Shortest ride");
    }
  }
  return {
    cards: matches.slice(0, 4).map((m) => m.card),
    count: matches.length,
    checkedAt: now.toISOString(),
  };
}

export function validateRoute(f: Filters, cities: string[]) {
  if (!f.from || !f.to || !f.date) {
    const missing = [
      !f.from && "departure city",
      !f.to && "destination",
      !f.date && "travel date",
    ].filter(Boolean);
    return "Please tell me your " + missing.join(" and ") + ".";
  }
  if (!cities.includes(f.from) || !cities.includes(f.to))
    return (
      "I can’t find one of those cities. Available cities include " +
      cities.slice(0, 10).join(", ") +
      "."
    );
  if (f.from === f.to) return "Choose two different cities.";
  if (f.date < nowIST())
    return "That date has passed in India. Which upcoming date should I check?";
  if ((f.after ?? 0) >= (f.before ?? 1440))
    return "Please use a time window within one calendar day in India.";
  return "";
}
