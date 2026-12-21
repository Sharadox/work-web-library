import type { Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Checks a job may still be quoted: refuses `job-canceled`, and `job-accepted` (detail `quotationId`, the accepted
 * one) once one of its quotations is accepted, as an accepted job changes through change orders.
 *
 * @example
 * await checkQuotationJob(transaction, jobId);
 */
export async function checkQuotationJob(database: Kysely<WorkDatabase>, jobId: string): Promise<void> {
  const canceled = await database
    .selectFrom("job_canceled")
    .select("id")
    .where("job_id", "=", jobId)
    .executeTakeFirst();
  if (canceled) throw new WorkRefusal("job-canceled", { jobId });
  const accepted = await database
    .selectFrom("quotation_accepted")
    .innerJoin("quotation", "quotation.id", "quotation_accepted.quotation_id")
    .select("quotation.id")
    .where("quotation.job_id", "=", jobId)
    .executeTakeFirst();
  if (accepted) throw new WorkRefusal("job-accepted", { jobId, quotationId: accepted.id });
}
