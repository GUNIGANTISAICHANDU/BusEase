import type { FastifyInstance, FastifyRequest } from "fastify";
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

  for (const admin of [false, true]) {
    const prefix = admin ? "/admin" : "/operator";
    async function fleet(req: FastifyRequest) {
      const user = await account(req, db, admin ? "ADMIN" : "OPERATOR");
      if (admin) return {};
      if (!user.operatorId || user.operator?.status !== "APPROVED") {
        throw new HttpError(403, "Operator approval required.");
      }
      return { operatorId: user.operatorId };
    }
    app.get(prefix + "/buses", async (req) => {
      const where = await fleet(req);
      return {
        buses: await db.bus.findMany({
          where,
          include: fleetDetails,
          orderBy: { createdAt: "desc" },
        }),
      };
    });
    app.post(prefix + "/buses", async (req, reply) => {
      const scope = await fleet(req);
      const operatorId = admin
        ? z.object({ operatorId: id }).parse(req.body).operatorId
        : scope.operatorId;
      if (!operatorId) throw new HttpError(403, "No fleet assigned.");
      const schema = admin ? busInput.extend({ operatorId: id }) : busInput;
      const { rows, model, isAc, isSleeper, registrationNo } = schema.parse(
        req.body,
      );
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
      const bus = await fleet(req);
      return {
        trips: await db.trip.findMany({
          where: { bus },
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
      const scope = await fleet(req);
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
          where: { id: busId, ...scope, operator: { status: "APPROVED" } },
        });
        // Serialize overlapping schedule checks on this bus.
        await tx.$queryRaw`SELECT id FROM buses WHERE id=${bus.id} AND "operatorId"=${bus.operatorId} FOR UPDATE`;
        if (
          await tx.trip.count({
            where: {
              busId,
              bus: scope,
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
      const bus = await fleet(req);
      const trip = await db.trip.findFirstOrThrow({
        where: { ...params.parse(req.params), bus },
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
      const bus = await fleet(req);
      const { id } = params.parse(req.params);
      return db.$transaction(
        async (tx) => {
          await lockTrip(tx, id, bus.operatorId);
          const trip = await tx.trip.findFirstOrThrow({ where: { id, bus } });
          if (trip.status !== "SCHEDULED" || trip.departureAt <= new Date())
            throw new HttpError(409, "Trip cannot be cancelled.");
          const rows = await tx.booking.findMany({
            where: { tripId: id, trip: { bus }, status: "CONFIRMED" },
          });
          for (const row of rows)
            await cancelConfirmed(tx, row, "Trip cancelled", true);
          await tx.booking.updateMany({
            where: { tripId: id, trip: { bus }, status: "HELD" },
            data: { status: "EXPIRED" },
          });
          await tx.seatReservation.deleteMany({
            where: { tripId: id, booking: { trip: { bus } } },
          });
          await tx.trip.update({
            where: { id, bus },
            data: { status: "CANCELLED" },
          });
          return { cancelled: true, refunds: rows.length };
        },
        { timeout: 15000 },
      );
    });
  }
}
