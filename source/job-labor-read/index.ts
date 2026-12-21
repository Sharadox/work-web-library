import type { Kysely } from "kysely";
import { createMoney } from "@sharadox/money-web-library/money";
import { costTime } from "@sharadox/work-web-library/time-cost";
import { listTimeEntries } from "@sharadox/work-web-library/time-entry-list";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { JobLabor } from "@sharadox/work-web-library/time-cost/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * A job's labor (for Profit per Job): the minutes on its tasks whose task type counts as labor (`task_type_labor`),
 * running ones up to now, and their cost at each staff member's hourly cost effective on each entry's day, per staff
 * member and in total; minutes without a known hourly cost are reported in `uncostedMinutes`. Throws
 * `WorkRefusal("job-missing")`.
 *
 * @example
 * const { cost, uncostedMinutes } = await readJobLabor(database, jobId, options);
 */
export async function readJobLabor(
  database: Kysely<WorkDatabase>,
  jobId: string,
  options: Pick<WorkOptions, "currency" | "timeZone" | "now">,
): Promise<JobLabor> {
  const job = await database.selectFrom("job").select("id").where("id", "=", jobId).executeTakeFirst();
  if (!job) throw new WorkRefusal("job-missing");
  const entries = (await listTimeEntries(database, { jobId }, options)).filter(({ labor }) => labor);
  const staffMembers = await costTime(database, entries, options);
  return {
    jobId,
    staffMembers,
    minutes: staffMembers.reduce((sum, line) => sum + line.minutes, 0),
    cost: createMoney(
      staffMembers.reduce((sum, line) => sum + line.cost.amount, 0),
      options.currency,
    ),
    uncostedMinutes: staffMembers.reduce((sum, line) => sum + line.uncostedMinutes, 0),
  };
}
