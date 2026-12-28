import type { QuotationAcceptOptions } from "@sharadox/work-web-library/quotation-accept/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/** What the quotation operations need: the company's options, and what accepting also does. */
export interface QuotationOperationOptions extends WorkOptions, Pick<QuotationAcceptOptions, "onAccepted"> {}
