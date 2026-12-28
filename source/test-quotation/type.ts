/** How far a test quotation goes. */
export interface TestQuotationInput {
  /** Days it stays valid; 30 when left out. */
  validityDays?: number;
  /** Offers it under a new terms version; true when left out. */
  terms?: boolean;
  /** Attaches a PDF; true when left out. */
  file?: boolean;
  /** Sends it; false when left out. */
  sent?: boolean;
  /** The job to quote; a new one with one priced item when left out. */
  jobId?: string;
}

/** A test quotation's ids and proofs. */
export interface TestQuotation {
  quotationId: string;
  jobId: string;
  /** The terms' SHA-256, or null without terms. */
  termsSha256: string | null;
  /** The PDF's SHA-256, or null without a file. */
  pdfSha256: string | null;
  fileId: string | null;
}
