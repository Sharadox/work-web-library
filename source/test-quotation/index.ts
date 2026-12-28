import { createHash, randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import { freezeQuotation } from "@sharadox/work-web-library/quotation-freeze";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import { createTestTermsVersion } from "@sharadox/work-web-library/test-terms-version";
import type { TestQuotation, TestQuotationInput } from "@sharadox/work-web-library/test-quotation/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Freezes a quotation for the quotation tests: of a new job with one priced item (or the job given), with terms and a
 * PDF unless asked not to, and sent when asked (its fact written directly).
 *
 * @example
 * const { quotationId } = await createTestQuotation(memory.database, options, { sent: true });
 */
export async function createTestQuotation(
  database: Kysely<WorkDatabase>,
  options: WorkOptions,
  { validityDays = 30, terms = true, file = true, sent = false, jobId }: TestQuotationInput = {},
): Promise<TestQuotation> {
  const job =
    jobId ??
    (await createTestQuotationJob(database, { items: [{ description: "Sofá", quantity: 1, unitAmount: 85000 }] }))
      .jobId;
  const version = terms ? await createTestTermsVersion(database) : null;
  const { quotationId } = await freezeQuotation(
    database,
    { jobId: job, validityDays, ...(version ? { termsVersionId: version.termsVersionId } : {}) },
    options,
  );
  let pdfSha256: string | null = null;
  let fileId: string | null = null;
  if (file) {
    pdfSha256 = createHash("sha256").update(quotationId).digest("hex");
    fileId = randomUUID();
    await database
      .insertInto("quotation_file")
      .values({ quotation_id: quotationId, file_id: fileId, sha_256: pdfSha256 })
      .execute();
  }
  if (sent) await database.insertInto("quotation_sent").values({ quotation_id: quotationId }).execute();
  return { quotationId, jobId: job, termsSha256: version?.sha256 ?? null, pdfSha256, fileId };
}
