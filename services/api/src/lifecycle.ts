import type { Booking, Prisma, PrismaClient } from "@prisma/client";
import { HttpError } from "./common.js";

export function active(now: Date): Prisma.BookingWhereInput {
  return {
    OR: [{ status: "CONFIRMED" }, { status: "HELD", expiresAt: { gt: now } }],
  };
}

// All seat changes for a trip take this row lock first, including the expiry sweep.
// An optional fleet filter keeps operator writes inside their own tenant.
export async function lockTrip(
  tx: Prisma.TransactionClient,
  tripId: string,
  operatorId?: string,
) {
  const rows = operatorId
    ? await tx.$queryRaw`SELECT t.id FROM trips t JOIN buses b ON b.id=t."busId"
        WHERE t.id=${tripId} AND b."operatorId"=${operatorId} FOR UPDATE OF t`
    : await tx.$queryRaw`SELECT id FROM trips WHERE id=${tripId} FOR UPDATE`;
  if (!Array.isArray(rows) || !rows.length)
    throw new HttpError(404, "Trip unavailable.");
}

export async function expire(
  tx: Prisma.TransactionClient,
  tripId: string,
  now: Date,
) {
  const expired = await tx.booking.updateManyAndReturn({
    where: { tripId, status: "HELD", expiresAt: { lte: now } },
    data: { status: "EXPIRED" },
    select: { id: true },
  });
  if (expired.length)
    await tx.seatReservation.deleteMany({
      where: { tripId, bookingId: { in: expired.map((b) => b.id) } },
    });
}

export async function sweep(db: PrismaClient) {
  const rows = await db.booking.findMany({
    where: { status: "HELD", expiresAt: { lte: new Date() } },
    select: { tripId: true },
    take: 200,
  });
  for (const id of new Set(rows.map((row) => row.tripId))) {
    await db.$transaction(async (tx) => {
      await lockTrip(tx, id);
      await expire(tx, id, new Date());
    });
  }
}

export function effective<T extends Booking>(booking: T) {
  if (
    booking.status === "HELD" &&
    booking.expiresAt &&
    booking.expiresAt.getTime() <= Date.now()
  ) {
    booking.status = "EXPIRED";
  }
  return booking;
}

export function quote(fare: number, tripCancelled = false) {
  const cancellationFee = tripCancelled ? 0 : Math.ceil(fare / 10);
  return { cancellationFee, refundAmount: fare - cancellationFee };
}

export async function cancelConfirmed(
  tx: Prisma.TransactionClient,
  booking: Booking,
  reason: string,
  tripCancelled = false,
) {
  const amounts = quote(booking.totalFare, tripCancelled);
  return tx.booking.update({
    where: { id: booking.id, tripId: booking.tripId, status: "CONFIRMED" },
    data: {
      ...amounts,
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancelReason: reason,
      reservations: { deleteMany: {} },
      refund: { create: { amount: amounts.refundAmount } },
    },
    include: { refund: true },
  });
}
