import type { Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Locks a job a change order is made for, for the rest of the transaction (so two change orders never take the same
 * number), and reads its title. Refuses `job-missing`, `job-canceled` and `job-not-accepted` (no accepted quotation).
 *
 * @example
 * const { title } = await lockChangeableJob(transaction, jobId);
 */
export async function lockChangeableJob(
  transaction: Kysely<WorkDatabase>,
  jobId: string,
): Promise<{ id: string; title: string }> {
  const job = await transaction
    .selectFrom("job")
    .select((expression) => [
      "job.id",
      "job.title",
      expression
        .exists(
          expression
            .selectFrom("job_canceled")
            .select("job_canceled.id")
            .whereRef("job_canceled.job_id", "=", "job.id"),
        )
        .as("canceled"),
      expression
        .exists(
          expression
            .selectFrom("quotation")
            .innerJoin("quotation_accepted", "quotation_accepted.quotation_id", "quotation.id")
            .select("quotation.id")
            .whereRef("quotation.job_id", "=", "job.id"),
        )
        .as("accepted"),
    ])
    .where("job.id", "=", jobId)
    .forUpdate()
    .executeTakeFirst();
  if (!job) throw new WorkRefusal("job-missing");
  if (job.canceled) throw new WorkRefusal("job-canceled");
  if (!job.accepted) throw new WorkRefusal("job-not-accepted");
  return { id: job.id, title: job.title };
}
