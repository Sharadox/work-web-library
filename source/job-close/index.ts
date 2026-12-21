import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Closes a delivered job (`job_closed`): nothing more happens to it. Whether anything is still owed is the
 * platform's to check before. Refuses `job-missing`, `job-canceled`, `job-closed` and `job-not-delivered`.
 *
 * @example
 * await closeJob(database, jobId);
 */
export async function closeJob(database: Kysely<WorkDatabase>, jobId: string): Promise<void> {
  return inTransaction(database, async (transaction) => {
    const job = await lockJob(transaction, jobId);
    if (!job.delivered) throw new WorkRefusal("job-not-delivered", { jobId });
    await transaction.insertInto("job_closed").values({ job_id: jobId }).execute();
  });
}
