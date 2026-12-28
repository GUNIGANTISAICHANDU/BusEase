import { HttpError } from "./common.js";

export const offers = [
  {
    code: "EASY10",
    percent: 10,
    limit: 150,
    minimum: 600,
    title: "10% off up to ₹150",
  },
  {
    code: "TOGETHER",
    percent: 0,
    limit: 200,
    minimum: 1800,
    title: "Flat ₹200 off",
  },
  { code: "HOP50", percent: 0, limit: 50, minimum: 299, title: "Flat ₹50 off" },
];

export function price(subtotal: number, code?: string) {
  if (!code) return { discount: 0, totalFare: subtotal };
  const offer = offers.find((item) => item.code === code);
  if (!offer) throw new HttpError(400, "Unknown offer code.");
  if (subtotal < offer.minimum)
    throw new HttpError(
      400,
      "This offer needs a fare of at least ₹" + offer.minimum + ".",
    );
  const discount = offer.percent
    ? Math.min(offer.limit, Math.floor((subtotal * offer.percent) / 100))
    : offer.limit;
  return { discount, totalFare: subtotal - discount, promoCode: offer.code };
}
