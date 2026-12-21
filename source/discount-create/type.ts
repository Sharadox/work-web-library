/** How much a discount takes: a percentage in basis points (1–10,000) or an amount in minor units (above 0). */
export type DiscountValue = { basisPoints: number; amount?: undefined } | { amount: number; basisPoints?: undefined };

/** A new discount: on an item (`itemId`) or on the whole job (`jobId`), one of them, with its description and value. */
export type DiscountCreateInput = ({ itemId: string; jobId?: undefined } | { jobId: string; itemId?: undefined }) & {
  description: string;
} & DiscountValue;
