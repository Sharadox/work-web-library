import type { Kysely } from "kysely";
import { setJobValue } from "@sharadox/work-web-library/job-value-set";
import { checkPriority } from "@sharadox/work-web-library/value-check";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Sets a job's priority (higher comes first in every feed, added to each task's own), or removes it with null.
 * Refuses `priority-invalid`, `job-missing`, `job-canceled`, `job-closed`.
 *
 * @example
 * await setJobPriority(database, { jobId, priority: 10 });
 */
export async function setJobPriority(
  database: Kysely<WorkDatabase>,
  { jobId, priority }: { jobId: string; priority: number | null },
): Promise<void> {
  const value = priority === null ? null : checkPriority(priority);
  await setJobValue(database, jobId, { table: "job_priority", column: "value", value });
}
