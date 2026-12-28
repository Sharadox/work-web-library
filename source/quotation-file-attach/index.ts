import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { translateDatabaseErrors } from "@sharadox/work-web-library/work-error-translate";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Attaches the rendered PDF (file-web-library's file, by id) and its SHA-256 (lowercase hexadecimal) to a draft
 * quotation, before it is sent; the acceptance proof records that hash. Refuses `quotation-missing`,
 * `quotation-not-draft`, `quotation-file-attached` (it already has one) and `file-invalid` (a SHA-256 that isn't one).
 *
 * @example
 * await attachQuotationFile(database, { quotationId, fileId, sha256 });
 */
export async function attachQuotationFile(
  database: Kysely<WorkDatabase>,
  { quotationId, fileId, sha256 }: { quotationId: string; fileId: string; sha256: string },
): Promise<void> {
  await inTransaction(database, async (transaction) => {
    const quotation = await findQuotation(transaction, quotationId, { lock: true });
    if (quotation.state !== "draft")
      throw new WorkRefusal("quotation-not-draft", { quotationId, state: quotation.state });
    await translateDatabaseErrors(
      () =>
        transaction
          .insertInto("quotation_file")
          .values({ quotation_id: quotationId, file_id: fileId, sha_256: sha256 })
          .execute(),
      { "23505": "quotation-file-attached", "23514": "file-invalid" },
    );
  });
}
