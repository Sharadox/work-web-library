import type { Money } from "@sharadox/money-web-library/money/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

/** The totals a quotation or a job's totals have in common (`Quotation`, `JobTotals`). */
export interface QuotationTotalValues {
  amount: Money;
  discount: Money;
  jobDiscount: Money;
  net: Money;
  tax: Money;
  total: Money;
  /** VAT per rate. */
  taxes: readonly { basisPoints: number; net: Money; tax: Money }[];
}

export interface QuotationTotalProperties {
  locale: WorkLocale;
  totals: QuotationTotalValues;
}
