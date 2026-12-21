/** What to freeze: the job, how many days the quotation is valid, and the terms it is offered under. */
export interface QuotationFreezeInput {
  jobId: string;
  /** Days after today (in the company's time zone) that the quotation stays valid: a whole number from 0 to 3650. */
  validityDays: number;
  /** The `terms_version` the quotation is offered under; without one it can't be accepted. */
  termsVersionId?: string;
}

/** A frozen draft quotation. */
export interface FrozenQuotation {
  quotationId: string;
  /** 1 for the job's first quotation, then one more each time. */
  version: number;
  /** Its display number (`Q-2027-0001`). */
  number: string;
  /** The last day it may be accepted, `yyyy-mm-dd`. */
  validUntil: string;
}
