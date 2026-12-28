import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { account, email, HttpError, id, name, params } from "./common.js";
import { price } from "./offers.js";
import {
  cancelConfirmed,
  effective,
  expire,
  lockTrip,
  quote,
  sweep,
} from "./lifecycle.js";

const input = z.strictObject({
  tripId: id,
  boardId: id.optional(),
  dropId: id.optional(),
  promoCode: z.string().trim().toUpperCase().max(30).optional(),
  name,
  email,
  phone: z
    .string()
    .trim()
    .regex(/^\+?\d{8,15}$/, "Use 8 to 15 digits."),
  seatLabels: z
    .array(z.string().min(1).max(12))
    .min(1)
    .max(6)
    .refine(
      (labels) => new Set(labels).size === labels.length,
      "Select distinct seats.",
    ),
});
const cancellation = z.strictObject({
  reason: z.string().trim().min(2).max(250),
});
const payment = () => ({
  paymentMethod: "DEMO",
  paymentRef: "DEMO-" + randomUUID(),
});
export const ticket = {
  trip: {
    include: {
      fromCity: true,
      toCity: true,
      bus: {
        select: {
          model: true,
          registrationNo: true,
          operator: { select: { name: true } },
        },
      },
    },
  },
  refund: true,
} as const;

export function bookings(app: FastifyInstance, db: PrismaClient) {
  let sweeping = false;
  const timer = setInterval(async () => {
    if (sweeping) return;
    sweeping = true;
    try {
      await sweep(db);
    } catch {
      app.log.error("Hold expiry sweep failed");
    } finally {
      sweeping = false;
    }
  }, 60000);
  timer.unref();
  app.addHook("onClose", async () => {
    clearInterval(timer);
  });

  for (const hold of [true, false]) {
    app.post(
      hold ? "/bookings/holds" : "/demo/bookings",
      async (req, reply) => {
        const user = await account(req, db, "CUSTOMER");
        const { tripId, seatLabels, boardId, dropId, promoCode, ...contact } =
          input.parse(req.body);
        const booking = await db.$transaction(async (tx) => {
          await lockTrip(tx, tripId);
          const now = new Date();
          const trip = await tx.trip.findFirst({
            where: {
              id: tripId,
              status: "SCHEDULED",
              departureAt: { gt: now },
              bus: { operator: { status: "APPROVED" } },
            },
            include: {
              stops: { orderBy: { time: "asc" } },
              bus: {
                include: { seats: { where: { label: { in: seatLabels } } } },
              },
            },
          });
          if (!trip) throw new HttpError(404, "Trip unavailable.");
          function stop(kind: string, selected?: string) {
            const choices = trip!.stops.filter((s) => s.kind === kind);
            const point = selected
              ? choices.find((s) => s.id === selected)
              : kind === "BOARD"
                ? choices[0]
                : choices.at(-1);
            if (selected && !point)
              throw new HttpError(400, "Choose a valid stop for this trip.");
            return point
              ? { name: point.name, time: point.time.toISOString() }
              : null;
          }
          const board = stop("BOARD", boardId),
            drop = stop("DROP", dropId);
          if (board && drop && board.time >= drop.time)
            throw new HttpError(400, "Choose stops in travel order.");
          const passengerData = { ...contact, board, drop };
          if (trip.bus.seats.length !== seatLabels.length)
            throw new HttpError(400, "Unknown seat.");
          await expire(tx, tripId, now);
          if (
            await tx.seatReservation.count({
              where: { tripId, seatLabel: { in: seatLabels } },
            })
          ) {
            throw new HttpError(
              409,
              "Seat no longer available. Refresh the seat map.",
            );
          }
          if (
            hold &&
            (await tx.booking.count({
              where: { tripId, userId: user.id, status: "HELD" },
            }))
          ) {
            throw new HttpError(
              409,
              "You have a hold on this trip. Open My bookings to finish it.",
            );
          }
          const subtotal = trip.bus.seats.reduce(
            (sum, s) => sum + trip.baseFare + s.extraFare,
            0,
          );
          const expiresAt = new Date(
            Math.min(now.getTime() + 600000, trip.departureAt.getTime()),
          );
          return tx.booking.create({
            data: {
              pnr: randomBytes(6).toString("hex").toUpperCase(),
              userId: user.id,
              tripId,
              seatLabels,
              passengerData,
              ...price(subtotal, promoCode),
              ...(hold
                ? { status: "HELD", expiresAt }
                : { status: "CONFIRMED", ...payment() }),
              reservations: {
                create: seatLabels.map((seatLabel) => ({ tripId, seatLabel })),
              },
            },
          });
        });
        return reply.code(201).send({
          booking,
          message: hold
            ? "Seats held."
            : "Demo booking confirmed. No payment was collected.",
        });
      },
    );
  }

  app.get("/bookings", async (req) => {
    const user = await account(req, db, "CUSTOMER");
    const rows = await db.booking.findMany({
      where: { userId: user.id },
      include: ticket,
      orderBy: { createdAt: "desc" },
    });
    return { bookings: rows.map(effective) };
  });

  async function scope(req: FastifyRequest, customerOnly = false) {
    const user = await account(
      req,
      db,
      "CUSTOMER",
      customerOnly ? "CUSTOMER" : "ADMIN",
    );
    return {
      ...params.parse(req.params),
      ...(user.role === "CUSTOMER" ? { userId: user.id } : {}),
    };
  }
  app.get("/bookings/:id", async (req) => {
    const booking = await db.booking.findUniqueOrThrow({
      where: await scope(req),
      include: ticket,
    });
    return { booking: effective(booking) };
  });
  app.get("/bookings/:id/quote", async (req) => {
    const booking = await db.booking.findUniqueOrThrow({
      where: await scope(req),
      include: { trip: true },
    });
    if (
      booking.status !== "CONFIRMED" ||
      booking.trip.departureAt <= new Date()
    ) {
      throw new HttpError(
        409,
        "Only confirmed bookings before departure can be cancelled.",
      );
    }
    return quote(booking.totalFare);
  });

  for (const action of ["confirm", "release", "cancel"] as const) {
    app.post("/bookings/:id/" + action, async (req) => {
      const where = await scope(req, action === "confirm");
      const reason =
        action === "cancel"
          ? cancellation.parse(req.body).reason
          : "Hold released";
      const { tripId } = await db.booking.findUniqueOrThrow({
        where,
        select: { tripId: true },
      });
      const booking = await db.$transaction(async (tx) => {
        await lockTrip(tx, tripId);
        const current = await tx.booking.findUniqueOrThrow({
          where,
          include: { trip: true },
        });
        const now = new Date();
        if (
          current.trip.departureAt <= now ||
          current.trip.status !== "SCHEDULED"
        ) {
          throw new HttpError(409, "Trip no longer open.");
        }
        if (action === "cancel") {
          if (current.status !== "CONFIRMED")
            throw new HttpError(409, "Booking is not confirmed.");
          return cancelConfirmed(tx, current, reason);
        }
        if (
          current.status !== "HELD" ||
          !current.expiresAt ||
          current.expiresAt <= now
        ) {
          throw new HttpError(409, "Hold has expired or already been used.");
        }
        return tx.booking.update({
          where: { ...where, status: "HELD", expiresAt: { gt: now } },
          data:
            action === "confirm"
              ? { status: "CONFIRMED", expiresAt: null, ...payment() }
              : {
                  status: "CANCELLED",
                  cancelReason: reason,
                  cancelledAt: now,
                  reservations: { deleteMany: {} },
                },
        });
      });
      return { booking };
    });
  }
}
