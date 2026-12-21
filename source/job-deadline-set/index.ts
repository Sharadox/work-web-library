import type { Kysely } from "kysely";
import { setJobValue } from "@sharadox/work-web-library/job-value-set";
import { checkDate } from "@sharadox/work-web-library/value-check";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets the date a job is due (carried backward through its tasks' dependencies) (`yyyy-mm-dd`), or removes it with null. Refuses `date-invalid`, `job-missing`,
 * `job-canceled`, `job-closed`.
 *
 * @example
 * await setJobDeadline(database, { jobId, deadlineOn: "2027-03-01" });
 */
export async function setJobDeadline(
  database: Kysely<WorkDatabase>,
  { jobId, deadlineOn }: { jobId: string; deadlineOn: string | null },
): Promise<void> {
  const value = deadlineOn === null ? null : checkDate(deadlineOn);
  await setJobValue(database, jobId, { table: "job_deadline", column: "due_on", value });
}
