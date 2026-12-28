import { sql, type Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { LockedJob } from "@sharadox/work-web-library/job-lock/type";

/**
 * Locks a job's row for the rest of the transaction (so two changes to it wait for each other) and reads its facts.
 * Refuses `job-missing`; unless `{ open: false }`, also `job-canceled` and `job-closed`.
 *
 * @example
 * const job = await lockJob(transaction, jobId);
 * if (job.accepted) throw new WorkRefusal("job-accepted");
 */
export async function lockJob(
  database: Kysely<WorkDatabase>,
  jobId: string,
  { open = true }: { open?: boolean } = {},
): Promise<LockedJob> {
  const job = await database
    .selectFrom("job")
    .select(["id", "title"])
    .select([
      sql<boolean>`exists (select 1 from job_canceled where job_canceled.job_id = job.id)`.as("canceled"),
      sql<boolean>`exists (select 1 from job_closed where job_closed.job_id = job.id)`.as("closed"),
      sql<boolean>`exists (select 1 from job_delivered where job_delivered.job_id = job.id)`.as("delivered"),
      sql<boolean>`exists (select 1 from quotation join quotation_accepted on quotation_accepted.quotation_id = quotation.id
        where quotation.job_id = job.id)`.as("accepted"),
      sql<boolean>`exists (select 1 from quotation join quotation_sent on quotation_sent.quotation_id = quotation.id
        where quotation.job_id = job.id)`.as("quoted"),
    ])
    .where("id", "=", jobId)
    .forUpdate()
    .executeTakeFirst();
  if (!job) throw new WorkRefusal("job-missing", { jobId });
  if (open && job.canceled) throw new WorkRefusal("job-canceled", { jobId });
  if (open && job.closed) throw new WorkRefusal("job-closed", { jobId });
  return job;
}
