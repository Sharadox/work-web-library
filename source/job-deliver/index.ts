import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Marks an accepted job delivered by hand (`job_delivered`), when none of its job-level tasks is still open.
 * Refuses `job-missing`, `job-canceled`, `job-closed`, `job-delivered`, `job-not-accepted` and `job-tasks-open`.
 *
 * @example
 * await deliverJob(database, jobId);
 */
export async function deliverJob(database: Kysely<WorkDatabase>, jobId: string): Promise<void> {
  return inTransaction(database, async (transaction) => {
    const job = await lockJob(transaction, jobId);
    if (job.delivered) throw new WorkRefusal("job-delivered", { jobId });
    if (!job.accepted) throw new WorkRefusal("job-not-accepted", { jobId });
    const { rows } = await sql<{ task_id: string }>`select task_job.task_id from task_job
      join task_open on task_open.task_id = task_job.task_id where task_job.job_id = ${jobId}
      order by task_job.task_id`.execute(transaction);
    if (rows.length > 0) throw new WorkRefusal("job-tasks-open", { taskIds: rows.map(({ task_id }) => task_id) });
    await transaction.insertInto("job_delivered").values({ job_id: jobId }).execute();
  });
}
