import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { setJobValue } from "@sharadox/work-web-library/job-value-set";
import { checkText } from "@sharadox/work-web-library/value-check";
import { TITLE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Changes a job's title and address (an address-web-library address; null removes it), all or nothing; anything
 * left out stays. Refuses `title-invalid`, `job-missing`, `job-canceled`, `job-closed`.
 *
 * @example
 * await updateJob(database, { jobId, title: "Living Room and Bedroom Curtains", addressId });
 */
export async function updateJob(
  database: Kysely<WorkDatabase>,
  { jobId, title, addressId }: { jobId: string; title?: string; addressId?: string | null },
): Promise<void> {
  const checked = title === undefined ? undefined : checkText(title, TITLE_MAXIMUM_LENGTH, "title-invalid");
  return inTransaction(database, async (transaction) => {
    await lockJob(transaction, jobId);
    if (checked !== undefined)
      await transaction.updateTable("job").set({ title: checked }).where("id", "=", jobId).execute();
    if (addressId !== undefined) {
      await setJobValue(transaction, jobId, { table: "job_address", column: "address_id", value: addressId });
    }
  });
}
