import type { Kysely } from "kysely";
import { setJobValue } from "@sharadox/work-web-library/job-value-set";
import { checkDate } from "@sharadox/work-web-library/value-check";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets the finish date staff promise the client, shown instead of the computed estimate (`yyyy-mm-dd`), or removes it with null. Refuses `date-invalid`, `job-missing`,
 * `job-canceled`, `job-closed`.
 *
 * @example
 * await setJobFinishEstimate(database, { jobId, finishOn: "2027-03-15" });
 */
export async function setJobFinishEstimate(
  database: Kysely<WorkDatabase>,
  { jobId, finishOn }: { jobId: string; finishOn: string | null },
): Promise<void> {
  const value = finishOn === null ? null : checkDate(finishOn);
  await setJobValue(database, jobId, { table: "job_finish_estimate_manual", column: "finish_on", value });
}
