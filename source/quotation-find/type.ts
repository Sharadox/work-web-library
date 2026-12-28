import type { QuotationState } from "@sharadox/work-web-library/quotation-state/type";

/** A quotation as the transitions need it: its job, number, validity and state. */
export interface FoundQuotation {
  id: string;
  jobId: string;
  version: number;
  number: string;
  /** `yyyy-mm-dd`. */
  validUntil: string;
  state: QuotationState;
}
