import type { Kysely } from "kysely";
import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Deletes a job that never had a quotation sent, with everything it holds (items, prices, discounts, draft
 * quotations, tasks, notes). Refuses `job-missing`, `job-quoted` (a quotation was sent: the job is canceled instead)
 * and `job-in-use` (another library's rows still name it).
 *
 * @example
 * await deleteJob(database, jobId);
 */
export async function deleteJob(database: Kysely<WorkDatabase>, jobId: string): Promise<void> {
  try {
    await inTransaction(database, async (transaction) => {
      const job = await lockJob(transaction, jobId, { open: false });
      if (job.quoted) throw new WorkRefusal("job-quoted", { jobId });
      // Draft quotations first: their lines name the items (RESTRICT).
      await transaction.deleteFrom("quotation").where("job_id", "=", jobId).execute();
      await transaction.deleteFrom("job").where("id", "=", jobId).execute();
    });
  } catch (error) {
    const code = databaseErrorCode(error);
    if (code === "23503" || code === "23001") throw new WorkRefusal("job-in-use", { jobId });
    throw error;
  }
}
