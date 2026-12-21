import type { Kysely } from "kysely";
import type { Money } from "@sharadox/money-web-library/money/type";
import type { ApprovalState } from "@sharadox/work-web-library/approval-state/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** An item a change order adds. */
export interface ChangeOrderItemAdd {
  itemTypeId: string;
  /** 1 to 2000 characters, trimmed. */
  description: string;
  /** In the item type's unit, more than 0, at most three decimals. */
  quantity: number;
  /** The unit price in minor units, typed by hand (`item_price_manual`); the item type's base price when left out. */
  unitAmount?: number;
}

/** A new unit price for an item of the job. */
export interface ChangeOrderPriceChange {
  itemId: string;
  /** In minor units. */
  unitAmount: number;
}

/** The changes a change order makes. */
export interface ChangeOrderChanges {
  addItems?: readonly ChangeOrderItemAdd[];
  removeItemIds?: readonly string[];
  priceChanges?: readonly ChangeOrderPriceChange[];
}

/** A new change order of an accepted job. */
export interface ChangeOrderCreate extends ChangeOrderChanges {
  jobId: string;
  /** Its approval's title (1 to 200 characters); the job's title when left out. */
  title?: string;
}

/** A change to a draft change order: each list given replaces the old one; one left out stays. */
export interface ChangeOrderUpdate extends ChangeOrderChanges {
  changeOrderId: string;
  title?: string;
}

/** What `createChangeOrder` made. */
export interface ChangeOrderCreated {
  changeOrderId: string;
  /** Its number, the next of the job's change orders (1, 2…). */
  number: number;
  /** Its approval, a draft of kind `change-order`. */
  approvalId: string;
}

/** What applying a change order did, for `onApplied`. */
export interface ChangeOrderApplied {
  changeOrderId: string;
  jobId: string;
  addedItemIds: string[];
  removedItemIds: string[];
}

/** What applying a change order does besides its own tables. */
export interface ChangeOrderApplyOptions {
  /**
   * Called in the same transaction once the change order is applied: the platform creates the added items' tasks,
   * adjusts the payment requests and recomputes the commission there. A throw undoes the whole approval.
   */
  onApplied?: (transaction: Kysely<WorkDatabase>, applied: ChangeOrderApplied) => Promise<void>;
}

/** An item a change order adds, as `readChangeOrder` gives it. */
export interface ChangeOrderAddedItem {
  itemId: string;
  itemTypeId: string;
  description: string;
  quantity: number;
  unitAmount: Money;
  /** Whether the unit price was typed by hand (else the item type's base price). */
  manual: boolean;
  /** quantity × unit amount. */
  lineAmount: Money;
}

/** An item a change order removes. */
export interface ChangeOrderRemovedItem {
  itemId: string;
  description: string;
  quantity: number;
  unitAmount: Money;
  /** What the line comes off by: quantity × unit amount. */
  lineAmount: Money;
}

/** A unit price a change order changes. */
export interface ChangeOrderRepricedItem {
  itemId: string;
  description: string;
  quantity: number;
  unitAmountBefore: Money;
  unitAmountAfter: Money;
  lineAmountBefore: Money;
  lineAmountAfter: Money;
}

/** A change order as `readChangeOrder` gives it. */
export interface ChangeOrder {
  id: string;
  jobId: string;
  number: number;
  approvalId: string;
  title: string;
  /** Its approval's state. */
  state: ApprovalState;
  applied: boolean;
  addedItems: ChangeOrderAddedItem[];
  removedItems: ChangeOrderRemovedItem[];
  repricedItems: ChangeOrderRepricedItem[];
  /**
   * The sum of the job's lines (quantity × unit amount, before discounts and tax) without the change order: today's
   * active items when it isn't applied, else `totalAfter − difference`.
   */
  totalBefore: Money;
  /** The same sum with it. */
  totalAfter: Money;
  /** What the change order adds to the lines' sum (negative when it lowers it). */
  difference: Money;
}
