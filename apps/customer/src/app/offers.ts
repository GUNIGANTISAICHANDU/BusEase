export type Offer = {
  title: string;
  code: string;
  minimum: number;
  percent: number;
  limit: number;
};
export function savings(offer: Offer, subtotal: number) {
  if (subtotal < offer.minimum) return 0;
  return offer.percent
    ? Math.min(offer.limit, Math.floor((subtotal * offer.percent) / 100))
    : offer.limit;
}
