import type { Money } from "@sharadox/money-web-library/money/type";
import type { QuotationState } from "@sharadox/work-web-library/quotation-state/type";

/** The unit an item's quantity is in, from its type. */
export type QuotationUnit = "piece" | "meter" | "square-meter";

/** A discount as frozen: its description and what it took off. */
export interface QuotationDiscount {
  description: string;
  amount: Money;
}

/** One frozen line. */
export interface QuotationLine {
  id: string;
  position: number;
  itemId: string;
  description: string;
  /** A decimal text without trailing zeros (`"2.5"`). */
  quantity: string;
  /** The item's type's unit now (the line doesn't freeze it). */
  unit: QuotationUnit;
  unitAmount: Money;
  /** Quantity × unit price, before discounts. */
  amount: Money;
  /** The line's own discounts, in order. */
  discounts: QuotationDiscount[];
  discount: Money;
  /** The line's share of the quotation's discounts. */
  jobDiscount: Money;
  net: Money;
  taxBasisPoints: number;
  tax: Money;
  /** With tax, after every discount. */
  total: Money;
}

/** The amounts at one tax rate. */
export interface QuotationRate {
  basisPoints: number;
  net: Money;
  tax: Money;
  total: Money;
}

/** When each of a quotation's facts happened (null: it hasn't). */
export interface QuotationFactTimes {
  sentAt: Date | null;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  withdrawnAt: Date | null;
  expiredAt: Date | null;
}

/** The acceptance proof. */
export interface QuotationAcceptance {
  typedName: string;
  ipAddress: string;
  userAgent: string;
  termsSha256: string;
  pdfSha256: string;
  /** The Account's Name, Identifier and Email as they were when it accepted. */
  name: string;
  identifier: string;
  email: string;
  /** The Account, while it exists. */
  accountId: string | null;
  earlyStart: boolean;
  acceptedAt: Date;
}

/** A quotation as frozen, with its state, file, terms, facts, views and proof. */
export interface Quotation {
  id: string;
  jobId: string;
  clientPartyId: string;
  version: number;
  number: string;
  /** `yyyy-mm-dd`. */
  validUntil: string;
  state: QuotationState;
  createdAt: Date;
  /** The lines' amounts before discounts. */
  amount: Money;
  /** The lines' own discounts. */
  discount: Money;
  /** The quotation's discounts. */
  jobDiscount: Money;
  net: Money;
  tax: Money;
  total: Money;
  lines: QuotationLine[];
  discounts: QuotationDiscount[];
  /** Highest rate first. */
  taxes: QuotationRate[];
  file: { fileId: string; sha256: string } | null;
  terms: {
    termsVersionId: string;
    identifier: string;
    localeIdentifier: string;
    sha256: string;
    fileId: string;
  } | null;
  facts: QuotationFactTimes;
  declineReason: string | null;
  viewedCount: number;
  lastViewedAt: Date | null;
  acceptance: QuotationAcceptance | null;
}
