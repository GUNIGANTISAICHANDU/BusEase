import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { HttpError, params } from "./common.js";
import { active } from "./lifecycle.js";
import { offers } from "./offers.js";

const searchQuery = z.object({
  from: z.string().trim().min(1).max(100),
  to: z.string().trim().min(1).max(100),
  date: z.iso.date(),
});

export function catalog(app: FastifyInstance, db: PrismaClient) {
  app.get("/offers", async () => ({ offers }));
  app.get("/buses/routes", async (req) => {
    const { date } = z.object({ date: z.iso.date() }).parse(req.query);
    const start = new Date(date + "T00:00:00+05:30");
    const departures = await db.trip.findMany({
      where: {
        status: "SCHEDULED",
        bus: { operator: { status: "APPROVED" } },
        departureAt: {
          gte: start,
          gt: new Date(),
          lt: new Date(+start + 86400000),
        },
      },
      select: {
        fromCity: { select: { name: true } },
        toCity: { select: { name: true } },
        baseFare: true,
      },
      orderBy: [{ baseFare: "asc" }, { id: "asc" }],
    });
    const routes = new Map<
      string,
      { from: string; to: string; fare: number; count: number }
    >();
    for (const { fromCity, toCity, baseFare } of departures) {
      const from = fromCity.name,
        to = toCity.name;
      const key = from + "→" + to;
      const route = routes.get(key) ?? { from, to, fare: baseFare, count: 0 };
      route.count++;
      routes.set(key, route);
    }
    return {
      routes: [...routes.values()].sort(
        (a, b) => b.count - a.count || a.from.localeCompare(b.from),
      ),
    };
  });
  app.get("/cities", async () => ({
    cities: await db.city.findMany({ orderBy: { name: "asc" } }),
  }));

  app.get("/buses/search", async (req) => {
    const query = searchQuery.parse(req.query);
    const start = new Date(query.date + "T00:00:00+05:30");
    const end = new Date(start.getTime() + 86400000);
    const [from, to] = await Promise.all(
      [query.from, query.to].map((city) =>
        db.city.findFirst({
          where: {
            OR: [
              { slug: city.toLowerCase() },
              { name: { equals: city, mode: "insensitive" } },
            ],
          },
        }),
      ),
    );
    if (!from || !to) throw new HttpError(404, "Choose cities from the list.");
    if (from.id === to.id)
      throw new HttpError(400, "Departure and destination must differ.");

    const trips = await db.trip.findMany({
      where: {
        fromCityId: from.id,
        toCityId: to.id,
        status: "SCHEDULED",
        departureAt: { gte: start, gt: new Date(), lt: end },
        bus: { operator: { status: "APPROVED" } },
      },
      include: {
        stops: {
          orderBy: { time: "asc" },
          select: { kind: true, name: true, time: true },
        },
        bus: {
          include: {
            operator: { select: { name: true } },
            _count: { select: { seats: true } },
          },
        },
      },
      orderBy: { departureAt: "asc" },
    });
    const used = await db.seatReservation.groupBy({
      by: ["tripId"],
      where: {
        tripId: { in: trips.map((t) => t.id) },
        booking: active(new Date()),
      },
      _count: true,
    });
    const counts = new Map(used.map((row) => [row.tripId, row._count]));
    return {
      from,
      to,
      count: trips.length,
      trips: trips.map((t) => ({
        id: t.id,
        from,
        to,
        departureAt: t.departureAt,
        arrivalAt: t.arrivalAt,
        fare: t.baseFare,
        stops: t.stops,
        seatsLeft: t.bus._count.seats - (counts.get(t.id) ?? 0),
        bus: {
          model: t.bus.model,
          isAc: t.bus.isAc,
          isSleeper: t.bus.isSleeper,
          amenities: t.bus.amenities,
        },
        operator: t.bus.operator,
      })),
    };
  });

  app.get("/buses/trips/:id", async (req) => {
    const { id } = params.parse(req.params);
    const trip = await db.trip.findFirst({
      where: {
        id,
        status: "SCHEDULED",
        departureAt: { gt: new Date() },
        bus: { operator: { status: "APPROVED" } },
      },
      include: {
        fromCity: true,
        toCity: true,
        stops: { orderBy: { time: "asc" } },
        bus: {
          include: {
            operator: { select: { name: true } },
            seats: { orderBy: [{ row: "asc" }, { col: "asc" }] },
          },
        },
      },
    });
    if (!trip) throw new HttpError(404, "Trip unavailable.");
    const locks = await db.seatReservation.findMany({
      where: { tripId: id, booking: active(new Date()) },
      select: { seatLabel: true },
    });
    const used = new Set(locks.map((lock) => lock.seatLabel));
    const seats = trip.bus.seats.map((s) => ({
      ...s,
      fare: trip.baseFare + s.extraFare,
      status: used.has(s.label) ? "BOOKED" : "AVAILABLE",
    }));
    return { trip, seats };
  });
}
