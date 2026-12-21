import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { checkText } from "@sharadox/work-web-library/value-check";
import { REASON_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Cancels a job with its reason, in one transaction with what it causes: its open tasks are canceled
 * (`task_canceled`), its approvals still draft or sent are withdrawn (`approval_withdrawn`), and so are its quotations
 * still draft or sent (`quotation_withdrawn`), so none can be accepted afterwards. Payments, stock and commissions are
 * the platform's to undo. Refuses `reason-invalid` (empty or over 2,000 characters), `job-missing`, `job-canceled`,
 * `job-closed` and `job-delivered`.
 *
 * @example
 * await cancelJob(database, { jobId, reason: "The client moved abroad." });
 */
export async function cancelJob(
  database: Kysely<WorkDatabase>,
  { jobId, reason }: { jobId: string; reason: string },
): Promise<void> {
  const reasonText = checkText(reason, REASON_MAXIMUM_LENGTH, "reason-invalid");
  return inTransaction(database, async (transaction) => {
    const job = await lockJob(transaction, jobId);
    if (job.delivered) throw new WorkRefusal("job-delivered", { jobId });
    await transaction.insertInto("job_canceled").values({ job_id: jobId, reason_text: reasonText }).execute();
    await sql`insert into task_canceled (task_id)
      select task_open.task_id from task_open where task_open.task_id in (
        select task_id from task_job where job_id = ${jobId}
        union select task_item.task_id from task_item join item on item.id = task_item.item_id where item.job_id = ${jobId})`.execute(
      transaction,
    );
    await sql`insert into approval_withdrawn (approval_id)
      select approval.id from approval where approval.job_id = ${jobId}
        and not exists (select 1 from approval_approved where approval_id = approval.id)
        and not exists (select 1 from approval_rejected where approval_id = approval.id)
        and not exists (select 1 from approval_withdrawn where approval_id = approval.id)`.execute(transaction);
    await sql`insert into quotation_withdrawn (quotation_id)
      select quotation.id from quotation where quotation.job_id = ${jobId}
        and not exists (select 1 from quotation_accepted where quotation_id = quotation.id)
        and not exists (select 1 from quotation_declined where quotation_id = quotation.id)
        and not exists (select 1 from quotation_expired where quotation_id = quotation.id)
        and not exists (select 1 from quotation_withdrawn where quotation_id = quotation.id)`.execute(transaction);
  });
}
