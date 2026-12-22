import type { ScreenAnswer } from "@sharadox/interface-web-library/screen-action/type";
import type { Quotation } from "@sharadox/work-web-library/quotation-read/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

/** What the client gives to accept (`quotation-accept`'s input, without the quotation). */
export interface QuotationClientAccept {
  /** The client's full name as typed: their signature. */
  typedName: string;
  /** Whether the work may start before the withdrawal period ends. */
  earlyStart: boolean;
}

export interface QuotationClientViewProperties {
  locale: WorkLocale;
  /** The quotation, on its way (`readQuotation`). */
  quotation: Promise<Quotation>;
  /** Where the quotation's terms are read (opened in a new tab by the application's link); without it, no link. */
  termsHref?: string;
  /** Where its PDF is downloaded; without it, no download. */
  pdfHref?: string;
  /** Accepts the sent quotation (the `quotation-accept` operation, the proof from the trusted context). */
  onAccept: (accept: QuotationClientAccept) => Promise<ScreenAnswer>;
  /** Declines it, with the client's reason when they give one (`quotation-decline`). */
  onDecline: (reason: string | null) => Promise<ScreenAnswer>;
}
