import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Writes `job_delivered` when a job is complete, and says whether it did: the job has an accepted quotation, isn't
 * canceled or delivered already, and either every job-level task (canceled ones aside) is finished, or, with none,
 * every active item (neither canceled nor pending a change, at least one) is done (each of its tasks finished or
 * canceled, at least one finished). Run in the transaction that finished or canceled a task.
 *
 * @example
 * const delivered = await deliverCompleteJob(transaction, jobId); // true
 */
export async function deliverCompleteJob(database: Kysely<WorkDatabase>, jobId: string): Promise<boolean> {
  return inTransaction(database, async (transaction) => {
    const { rows } = await sql<{ complete: boolean }>`
      with
        job_task as (
          select task_job.task_id from task_job
          where task_job.job_id = ${jobId}
            and not exists (select 1 from task_canceled where task_canceled.task_id = task_job.task_id)),
        active_item as (
          select item.id from item
          where item.job_id = ${jobId}
            and not exists (select 1 from item_canceled where item_canceled.item_id = item.id)
            and not exists (select 1 from item_pending_change where item_pending_change.item_id = item.id))
      select
        exists (select 1 from quotation join quotation_accepted on quotation_accepted.quotation_id = quotation.id
            where quotation.job_id = ${jobId})
        and not exists (select 1 from job_canceled where job_canceled.job_id = ${jobId})
        and not exists (select 1 from job_delivered where job_delivered.job_id = ${jobId})
        and case
          when exists (select 1 from job_task) then not exists (
            select 1 from job_task
            where not exists (select 1 from task_finished where task_finished.task_id = job_task.task_id))
          else exists (select 1 from active_item) and not exists (
            select 1 from active_item
            where not exists (
                select 1 from task_item join task_finished on task_finished.task_id = task_item.task_id
                where task_item.item_id = active_item.id)
              or exists (
                select 1 from task_item join task_open on task_open.task_id = task_item.task_id
                where task_item.item_id = active_item.id))
        end as complete`.execute(transaction);
    if (!rows[0]!.complete) return false;
    await transaction.insertInto("job_delivered").values({ job_id: jobId }).execute();
    return true;
  });
}
