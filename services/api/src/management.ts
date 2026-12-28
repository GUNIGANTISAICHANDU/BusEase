import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { account, HttpError, id, name, params } from "./common.js";
import { cancelConfirmed, effective, lockTrip } from "./lifecycle.js";
import { ticket } from "./bookings.js";

const busInput = z.strictObject({
  registrationNo: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{4,24}$/),
  model: name,
  rows: z.number().int().min(1).max(20),
  isAc: z.boolean(),
  isSleeper: z.boolean(),
});
const schedule = z.strictObject({
  busId: id,
  fromCityId: id,
  toCityId: id,
  baseFare: z.number().int().min(1).max(100000),
  departureAt: z.iso.datetime({ offset: true }),
  arrivalAt: z.iso.datetime({ offset: true }),
});
const fleetDetails = {
  operator: { select: { name: true } },
  _count: { select: { seats: true } },
} as const;

export function management(app: FastifyInstance, db: PrismaClient) {
  app.get("/admin/overview", async (req) => {
    await account(req, db, "ADMIN");
    const [customers, pending, buses, trips, confirmed] = await db.$transaction(
      [
        db.user.count({ where: { role: "CUSTOMER" } }),
        db.operator.count({ where: { status: "PENDING" } }),
        db.bus.count(),
        db.trip.count({
          where: { status: "SCHEDULED", departureAt: { gt: new Date() } },
        }),
        db.booking.count({ where: { status: "CONFIRMED" } }),
      ],
    );
    return { customers, pending, buses, trips, confirmed };
  });
  app.get("/admin/operators", async (req) => {
    await account(req, db, "ADMIN");
    return {
      operators: await db.operator.findMany({ orderBy: { createdAt: "desc" } }),
    };
  });
  app.post("/admin/operators/:id/status", async (req) => {
    await account(req, db, "ADMIN");
    const data = z
      .strictObject({ status: z.enum(["APPROVED", "REJECTED"]) })
      .parse(req.body);
    const operator = await db.operator.update({
      where: { ...params.parse(req.params), status: "PENDING" },
      data,
    });
    return { operator };
  });
  app.get("/admin/bookings", async (req) => {
    await account(req, db, "ADMIN");
    const rows = await db.booking.findMany({
      orderBy: { createdAt: "desc" },
      include: ticket,
    });
    return { bookings: rows.map(effective) };
  });

  {
    const prefix = "/admin";
    app.get(prefix + "/buses", async (req) => {
      await account(req, db, "ADMIN");
      return {
        buses: await db.bus.findMany({
          include: fleetDetails,
          orderBy: { createdAt: "desc" },
        }),
      };
    });
    app.post(prefix + "/buses", async (req, reply) => {
      await account(req, db, "ADMIN");
      const schema = busInput.extend({ operatorId: id });
      const { operatorId, rows, model, isAc, isSleeper, registrationNo } =
        schema.parse(req.body);
      await db.operator.findUniqueOrThrow({
        where: { id: operatorId, status: "APPROVED" },
      });
      const bus = await db.bus.create({
        data: {
          operatorId,
          model,
          isAc,
          isSleeper,
          registrationNo,
          seats: {
            create: Array.from({ length: rows * 3 }, (_, i) => ({
              label: String(Math.floor(i / 3) + 1) + "ABC"[i % 3],
              row: Math.floor(i / 3),
              col: i % 3,
              seatType: isSleeper ? ("SLEEPER" as const) : ("SEATER" as const),
            })),
          },
        },
        include: fleetDetails,
      });
      return reply.code(201).send({ bus });
    });

    app.get(prefix + "/trips", async (req) => {
      await account(req, db, "ADMIN");
      return {
        trips: await db.trip.findMany({
          include: {
            fromCity: true,
            toCity: true,
            bus: { include: fleetDetails },
          },
          orderBy: { departureAt: "desc" },
        }),
      };
    });
    app.post(prefix + "/trips", async (req, reply) => {
      await account(req, db, "ADMIN");
      const data = schedule.parse(req.body);
      const { busId, fromCityId, toCityId } = data;
      const departureAt = new Date(data.departureAt),
        arrivalAt = new Date(data.arrivalAt);
      if (
        fromCityId === toCityId ||
        departureAt <= new Date() ||
        arrivalAt <= departureAt
      ) {
        throw new HttpError(
          400,
          "Choose distinct cities and future times in order.",
        );
      }
      const trip = await db.$transaction(async (tx) => {
        const bus = await tx.bus.findFirstOrThrow({
          where: { id: busId, operator: { status: "APPROVED" } },
        });
        // Serialize overlapping schedule checks on this bus.
        await tx.$queryRaw`SELECT id FROM buses WHERE id=${bus.id} AND "operatorId"=${bus.operatorId} FOR UPDATE`;
        if (
          await tx.trip.count({
            where: {
              busId,

              status: "SCHEDULED",
              departureAt: { lt: arrivalAt },
              arrivalAt: { gt: departureAt },
            },
          })
        )
          throw new HttpError(409, "This bus already has a trip at that time.");
        return tx.trip.create({ data: { ...data, departureAt, arrivalAt } });
      });
      return reply.code(201).send({ trip });
    });

    app.get(prefix + "/trips/:id/manifest", async (req) => {
      await account(req, db, "ADMIN");
      const trip = await db.trip.findFirstOrThrow({
        where: { ...params.parse(req.params) },
        select: {
          bookings: {
            where: { status: "CONFIRMED" },
            select: { pnr: true, seatLabels: true, passengerData: true },
          },
        },
      });
      return { passengers: trip.bookings };
    });
    app.post(prefix + "/trips/:id/cancel", async (req) => {
      await account(req, db, "ADMIN");
      const { id } = params.parse(req.params);
      return db.$transaction(
        async (tx) => {
          await lockTrip(tx, id);
          const trip = await tx.trip.findFirstOrThrow({ where: { id } });
          if (trip.status !== "SCHEDULED" || trip.departureAt <= new Date())
            throw new HttpError(409, "Trip cannot be cancelled.");
          const rows = await tx.booking.findMany({
            where: { tripId: id, status: "CONFIRMED" },
          });
          for (const row of rows)
            await cancelConfirmed(tx, row, "Trip cancelled", true);
          await tx.booking.updateMany({
            where: { tripId: id, status: "HELD" },
            data: { status: "EXPIRED" },
          });
          await tx.seatReservation.deleteMany({
            where: { tripId: id },
          });
          await tx.trip.update({
            where: { id },
            data: { status: "CANCELLED" },
          });
          return { cancelled: true, refunds: rows.length };
        },
        { timeout: 15000 },
      );
    });
  }
}
