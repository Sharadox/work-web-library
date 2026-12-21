import type { Money } from "@sharadox/money-web-library/money/type";
import type { QuotationState } from "@sharadox/work-web-library/quotation-state/type";

/** Which quotations to list: one job's, one client's, or every one; and which page. */
export interface QuotationListInput {
  jobId?: string;
  /** The client party of the quotations' jobs. */
  clientPartyId?: string;
  cursor?: string | null;
  limit?: number;
}

/** A quotation as lists show it. */
export interface QuotationSummary {
  id: string;
  jobId: string;
  clientPartyId: string;
  version: number;
  number: string;
  /** `yyyy-mm-dd`. */
  validUntil: string;
  state: QuotationState;
  total: Money;
  createdAt: Date;
}
