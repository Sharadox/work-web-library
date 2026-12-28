import type { Money } from "@sharadox/money-web-library/money/type";

/** One discount as it applies: its row, its description, its percentage (null for a fixed amount) and what it took. */
export interface JobTotalDiscount {
  discountId: string;
  description: string;
  /** The percentage in basis points; null when the discount is a fixed amount. */
  basisPoints: number | null;
  /** What it took off. */
  amount: Money;
}

/** One active item's amounts. */
export interface JobTotalLine {
  itemId: string;
  position: number;
  description: string;
  /** The quantity as a decimal text without trailing zeros (`"2.5"`). */
  quantity: string;
  /** The item's tax rate in basis points. */
  taxBasisPoints: number;
  /** The item's unit price (with tax when prices include it). */
  unitAmount: Money;
  /** Quantity × unit price, before any discount. */
  amount: Money;
  /** The item's own discounts, in the order they were made. */
  discounts: JobTotalDiscount[];
  /** What the item's own discounts took off. */
  discount: Money;
  /** The line's share of the job's discounts. */
  jobDiscount: Money;
  /** Without tax, after every discount. */
  net: Money;
  tax: Money;
  /** With tax, after every discount: what the client pays for the line. */
  total: Money;
}

/** The amounts at one tax rate. */
export interface JobTotalRate {
  basisPoints: number;
  net: Money;
  tax: Money;
  total: Money;
}

/** A job's lines and totals, as a quotation would freeze them now. */
export interface JobTotals {
  jobId: string;
  currency: string;
  pricesIncludeTax: boolean;
  /** The active items (not canceled, not waiting on a change order), in position order. */
  lines: JobTotalLine[];
  /** The job's own discounts, in the order they were made. */
  discounts: JobTotalDiscount[];
  /** The sum of the lines' amounts before discounts. */
  amount: Money;
  /** The sum of the items' own discounts. */
  discount: Money;
  /** What the job's discounts took off. */
  jobDiscount: Money;
  net: Money;
  tax: Money;
  total: Money;
  /** The amounts per tax rate, highest rate first. */
  taxes: JobTotalRate[];
}
