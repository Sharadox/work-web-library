/** A discount for a test job: a percentage (basis points) or an amount (minor units). */
export type TestDiscount = { description: string; basisPoints: number } | { description: string; amount: number };

/** An item for a test job. */
export interface TestItem {
  description: string;
  /** A number or a decimal text (`"2.5"`). */
  quantity: number | string;
  /** The unit price in minor units; left out, the item has no price. */
  unitAmount?: number;
  /** The tax rate in basis points; 2300 when left out. */
  taxBasisPoints?: number;
  /** The item type's unit; `piece` when left out. */
  unit?: "piece" | "meter" | "square-meter";
  discounts?: readonly TestDiscount[];
  /** Writes `item_canceled`. */
  canceled?: boolean;
  /** Writes `item_pending_change` (with a change order). */
  pendingChange?: boolean;
}

/** What a test job is made of. */
export interface TestJobInput {
  items: readonly TestItem[];
  discounts?: readonly TestDiscount[];
  /** The client's party id; a new one when left out. */
  clientPartyId?: string;
  /** Writes `job_canceled`. */
  canceled?: boolean;
}

/** A test job's ids. */
export interface TestJob {
  jobId: string;
  clientPartyId: string;
  /** In the order given. */
  itemIds: string[];
}
