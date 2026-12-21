import { z } from "zod";
import { isCursor } from "@sharadox/interface-web-library/page";
import { calculateJobTotals } from "@sharadox/work-web-library/job-total-calculate";
import { acceptQuotation } from "@sharadox/work-web-library/quotation-accept";
import { declineQuotation } from "@sharadox/work-web-library/quotation-decline";
import { extendQuotation } from "@sharadox/work-web-library/quotation-extend";
import { attachQuotationFile } from "@sharadox/work-web-library/quotation-file-attach";
import { freezeQuotation } from "@sharadox/work-web-library/quotation-freeze";
import { listQuotations } from "@sharadox/work-web-library/quotation-list";
import { readQuotation } from "@sharadox/work-web-library/quotation-read";
import { sendQuotation } from "@sharadox/work-web-library/quotation-send";
import { QUOTATION_STATES } from "@sharadox/work-web-library/quotation-state";
import { recordQuotationView } from "@sharadox/work-web-library/quotation-view-record";
import { withdrawQuotation } from "@sharadox/work-web-library/quotation-withdraw";
import { REASON_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { declareOperation } from "@sharadox/work-web-library/work-operation";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { QuotationOperationOptions } from "@sharadox/work-web-library/quotation-operation/type";

const id = z.uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const text = (maximum: number) => z.string().max(maximum);
const money = z.object({ amount: z.number().int(), currency: z.string() });
const state = z.enum(QUOTATION_STATES);
const discount = z.object({ description: z.string(), amount: money });
const jobDiscount = discount.extend({ discountId: id, basisPoints: z.number().int().nullable() });
const rate = z.object({ basisPoints: z.number().int(), net: money, tax: money, total: money });
const amounts = { amount: money, discount: money, jobDiscount: money, net: money, tax: money, total: money };

const jobTotals = z.object({
  jobId: id,
  currency: z.string(),
  pricesIncludeTax: z.boolean(),
  lines: z.array(
    z.object({
      itemId: id,
      position: z.number().int(),
      description: z.string(),
      quantity: z.string(),
      taxBasisPoints: z.number().int(),
      unitAmount: money,
      discounts: z.array(jobDiscount),
      ...amounts,
    }),
  ),
  discounts: z.array(jobDiscount),
  ...amounts,
  taxes: z.array(rate),
});
const summary = z.object({
  id,
  jobId: id,
  clientPartyId: id,
  version: z.number().int(),
  number: z.string(),
  validUntil: day,
  state,
  total: money,
  createdAt: z.date(),
});
const quotation = summary.extend({
  ...amounts,
  lines: z.array(
    z.object({
      id,
      position: z.number().int(),
      itemId: id,
      description: z.string(),
      quantity: z.string(),
      unit: z.enum(["piece", "meter", "square-meter"]),
      unitAmount: money,
      discounts: z.array(discount),
      taxBasisPoints: z.number().int(),
      ...amounts,
    }),
  ),
  discounts: z.array(discount),
  taxes: z.array(rate),
  file: z.object({ fileId: id, sha256: z.string() }).nullable(),
  terms: z
    .object({
      termsVersionId: id,
      identifier: z.string(),
      localeIdentifier: z.string(),
      sha256: z.string(),
      fileId: id,
    })
    .nullable(),
  facts: z.object({
    sentAt: z.date().nullable(),
    acceptedAt: z.date().nullable(),
    declinedAt: z.date().nullable(),
    withdrawnAt: z.date().nullable(),
    expiredAt: z.date().nullable(),
  }),
  declineReason: z.string().nullable(),
  viewedCount: z.number().int(),
  lastViewedAt: z.date().nullable(),
  acceptance: z
    .object({
      typedName: z.string(),
      ipAddress: z.string(),
      userAgent: z.string(),
      termsSha256: z.string(),
      pdfSha256: z.string(),
      name: z.string(),
      identifier: z.string(),
      email: z.string(),
      accountId: id.nullable(),
      earlyStart: z.boolean(),
      acceptedAt: z.date(),
    })
    .nullable(),
});
const byQuotation = z.object({ quotationId: id });

/**
 * The totals and quotation operations, each declared once for an application's operation registry (its API routes,
 * server actions, OpenAPI and `llms.txt`): `job-total-read`, `quotation-list`, `quotation-read`, `quotation-freeze`,
 * `quotation-file-attach`, `quotation-send`, `quotation-withdraw`, `quotation-extend`, `quotation-accept`,
 * `quotation-decline` and `quotation-view-record`. Each names the way of the Action it needs; the application picks
 * the Action (`quotation`, or a client's `own-work` for reading, accepting, declining and recording a view, scoped to
 * their own jobs), checks it, parses the input with `input`, and answers a `WorkRefusal` as `{ "refused": reason }`.
 * The platform's own `quotation-send` freezes, renders the PDF, attaches it and sends, from these.
 *
 * @example
 * const operations = createQuotationOperations({ ...options, onAccepted: createAcceptedWork });
 * const freeze = operations["quotation-freeze"];
 * const { quotationId } = await freeze.run(database, freeze.input.parse(body));
 */
export function createQuotationOperations(options: QuotationOperationOptions) {
  return {
    "job-total-read": declareOperation({
      name: "job-total-read",
      way: "read",
      description:
        "Reads a job's lines and totals as a quotation would freeze them now: each active item's amount, own discounts, share of the job's discounts, net, tax and total, the totals and the amounts per tax rate.",
      input: z.object({ jobId: id }),
      output: jobTotals,
      run: (database, { jobId }) => calculateJobTotals(database, jobId, options),
    }),
    "quotation-list": declareOperation({
      name: "quotation-list",
      way: "read",
      description:
        "Lists quotations newest first, a page at a time: one job's, every quotation of one client party, or every one; each with its number, version, validity, state and total.",
      input: z.object({
        jobId: id.optional(),
        clientPartyId: id.optional(),
        cursor: z.string().refine(isCursor, "not a cursor").nullable().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }),
      output: z.object({ items: z.array(summary), nextCursor: z.string().nullable() }),
      run: (database, input) => listQuotations(database, input, options),
    }),
    "quotation-read": declareOperation({
      name: "quotation-read",
      way: "read",
      description:
        "Reads one quotation as frozen: its lines, discounts, taxes and totals, its state, PDF, terms, when each fact happened, its views and the acceptance proof.",
      input: byQuotation,
      output: quotation,
      run: async (database, { quotationId }) => {
        const found = await readQuotation(database, quotationId, options);
        if (!found) throw new WorkRefusal("quotation-missing", { quotationId });
        return found;
      },
    }),
    "quotation-freeze": declareOperation({
      name: "quotation-freeze",
      way: "create",
      description:
        "Freezes a job as it is now into a draft quotation, its next version and number, valid for the days given, under a terms version; nothing is sent.",
      input: z.object({ jobId: id, validityDays: z.number().int().min(0).max(3650), termsVersionId: id.optional() }),
      output: z.object({ quotationId: id, version: z.number().int(), number: z.string(), validUntil: day }),
      run: (database, input) => freezeQuotation(database, input, options),
    }),
    "quotation-file-attach": declareOperation({
      name: "quotation-file-attach",
      way: "write",
      description: "Attaches a draft quotation's rendered PDF (a stored file's id) and its SHA-256, before it is sent.",
      input: z.object({ quotationId: id, fileId: id, sha256 }),
      output: z.null(),
      run: async (database, input) => {
        await attachQuotationFile(database, input);
        return null;
      },
    }),
    "quotation-send": declareOperation({
      name: "quotation-send",
      way: "write",
      description:
        "Marks a draft quotation sent, withdrawing the job's open sent one it replaces; rendering and emailing are the application's.",
      input: byQuotation,
      output: z.object({ withdrawnQuotationId: id.nullable() }),
      run: (database, { quotationId }) => sendQuotation(database, quotationId, options),
    }),
    "quotation-withdraw": declareOperation({
      name: "quotation-withdraw",
      way: "write",
      description: "Withdraws a draft or sent quotation, which can then no longer be accepted.",
      input: byQuotation,
      output: z.null(),
      run: async (database, { quotationId }) => {
        await withdrawQuotation(database, quotationId);
        return null;
      },
    }),
    "quotation-extend": declareOperation({
      name: "quotation-extend",
      way: "write",
      description: "Extends an expired quotation to a new last day (today or later), so it can be accepted again.",
      input: z.object({ quotationId: id, validUntil: day }),
      output: z.null(),
      run: async (database, input) => {
        await extendQuotation(database, input, options);
        return null;
      },
    }),
    "quotation-accept": declareOperation({
      name: "quotation-accept",
      way: "write",
      description:
        "Accepts a sent quotation before the end of its last day, storing the proof (the typed name, address, browser, the terms' and PDF's SHA-256, the Account as it is) and starting the job's work. The application fills the Account, address and browser from the caller, never from the body.",
      input: z.object({
        quotationId: id,
        accountId: id,
        person: z.object({ name: text(200), identifier: text(200), email: text(320) }),
        typedName: text(200),
        ipAddress: text(64),
        userAgent: text(1000),
        earlyStart: z.boolean(),
      }),
      output: z.object({ quotationId: id, jobId: id }),
      run: (database, input) => acceptQuotation(database, input, options),
    }),
    "quotation-decline": declareOperation({
      name: "quotation-decline",
      way: "write",
      description: "Declines a sent quotation, with the client's reason when they give one.",
      input: z.object({ quotationId: id, reasonText: text(REASON_MAXIMUM_LENGTH).optional() }),
      output: z.null(),
      run: async (database, input) => {
        await declineQuotation(database, input);
        return null;
      },
    }),
    "quotation-view-record": declareOperation({
      name: "quotation-view-record",
      way: "read",
      description:
        "Records that the client opened a sent quotation, with a SHA-256 of their address (never the address).",
      input: z.object({ quotationId: id, ipHash: sha256 }),
      output: z.null(),
      run: async (database, input) => {
        await recordQuotationView(database, input);
        return null;
      },
    }),
  };
}
