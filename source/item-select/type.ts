import type { Money } from "@sharadox/money-web-library/money/type";
import type { Discount } from "@sharadox/work-web-library/job-select/type";
import type { ItemUnit } from "@sharadox/work-web-library/work-configuration-write/type";

/** An item of a job, with its price and discounts. */
export interface Item {
  id: string;
  jobId: string;
  /** Its item type's identifier. */
  itemType: string;
  position: number;
  description: string;
  quantity: number;
  unit: ItemUnit;
  /** The price of one unit (`item_price`), or null when it has none yet. */
  unitPrice: Money | null;
  /** The tax rate of its price, or null without a price. */
  taxRate: { identifier: string; basisPoints: number } | null;
  /** Its price was typed by staff (`item_price_manual`), so base price changes leave it. */
  priceManual: boolean;
  canceled: boolean;
  /** Added by a change order not yet approved. */
  pendingChange: boolean;
  /** Its label's code (8 Crockford base-32 characters), for the workshop's labels. */
  labelCode: string | null;
  /** Its discounts, oldest first. */
  discounts: Discount[];
}
