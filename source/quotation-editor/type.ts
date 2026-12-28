import type { ScreenAnswer } from "@sharadox/interface-web-library/screen-action/type";
import type { Money } from "@sharadox/money-web-library/money/type";
import type { Item } from "@sharadox/work-web-library/item-select/type";
import type { JobTotals } from "@sharadox/work-web-library/job-total-calculate/type";
import type { Discount } from "@sharadox/work-web-library/job-select/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

/** An item type to add, by identifier, with its name in the page's language. */
export interface QuotationEditorItemType {
  identifier: string;
  name: string;
}

/** A new item, as the editor's Add Item form gives it (`item-create`'s input, without the job). */
export interface QuotationEditorItemAdd {
  itemType: string;
  description: string;
  quantity: number;
}

/** A new job discount: a percentage in basis points, or an amount in minor units (`discount-create`). */
export type QuotationEditorDiscountAdd =
  | { description: string; basisPoints: number; amount?: undefined }
  | { description: string; amount: number; basisPoints?: undefined };

export interface QuotationEditorProperties {
  locale: WorkLocale;
  /** The job's currency (`WorkOptions.currency`). */
  currency: string;
  /** The job's items in their order, on their way (`listItems`). Canceled items are left out. */
  items: Promise<Item[]>;
  /** The job's totals (`calculateJobTotals`), or null while an item has no price (`item-unpriced`). */
  totals: Promise<JobTotals | null>;
  /** The job's own discounts (`Job.discounts`), on their way. */
  discounts: Promise<Discount[]>;
  /** The item types the Add Item form offers. */
  itemTypes: readonly QuotationEditorItemType[];
  /** False shows everything read-only (an accepted job is changed by change orders). True by default. */
  editable?: boolean;
  /** Server actions, each answering null once done or a refusal; the page's data is then read again. */
  onItemAdd: (item: QuotationEditorItemAdd) => Promise<ScreenAnswer>;
  onItemRemove: (itemId: string) => Promise<ScreenAnswer>;
  onPriceSet: (itemId: string, unitAmount: Money) => Promise<ScreenAnswer>;
  onDiscountAdd: (discount: QuotationEditorDiscountAdd) => Promise<ScreenAnswer>;
  onDiscountRemove: (discountId: string) => Promise<ScreenAnswer>;
  /** Freezes, renders and sends the quotation (the application's `quotation-send`). */
  onSend: () => Promise<ScreenAnswer>;
}
