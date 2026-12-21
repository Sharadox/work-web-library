import type { Kysely } from "kysely";
import { setJobValue } from "@sharadox/work-web-library/job-value-set";
import { checkDate } from "@sharadox/work-web-library/value-check";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets the date a job may start (no task of it is ready before) (`yyyy-mm-dd`), or removes it with null. Refuses `date-invalid`, `job-missing`,
 * `job-canceled`, `job-closed`.
 *
 * @example
 * await setJobStart(database, { jobId, startOn: "2027-02-01" });
 */
export async function setJobStart(
  database: Kysely<WorkDatabase>,
  { jobId, startOn }: { jobId: string; startOn: string | null },
): Promise<void> {
  const value = startOn === null ? null : checkDate(startOn);
  await setJobValue(database, jobId, { table: "job_start", column: "starts_on", value });
}
