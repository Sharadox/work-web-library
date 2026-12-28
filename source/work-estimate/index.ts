import type { Kysely } from "kysely";
import { currentDay } from "@sharadox/work-web-library/work";
import { readFeedTasks } from "@sharadox/work-web-library/feed-task-read";
import { estimateJobs } from "@sharadox/work-web-library/job-estimate";
import type { FeedOptions } from "@sharadox/work-web-library/feed-task-read/type";
import type { Estimate, Worker } from "@sharadox/work-web-library/job-estimate/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * When every accepted job is expected to be done (`estimateJobs` over the open tasks of accepted jobs from
 * `readFeedTasks`), with the workers the platform gives (each Account with its Roles and absences), the company's
 * workdays and hours, from today in its time zone. A job's `job_finish_estimate_manual` isn't applied here: the
 * platform shows it over the estimate.
 *
 * @example
 * const { jobs } = await estimateWork(database, { workers }, options);
 */
export async function estimateWork(
  database: Kysely<WorkDatabase>,
  { workers }: { workers: readonly Worker[] },
  options: FeedOptions,
): Promise<Estimate> {
  const tasks = (await readFeedTasks(database, options)).filter((task) => task.jobAccepted);
  return estimateJobs(tasks, {
    today: currentDay(options),
    workers,
    workdays: options.workdays,
    hours: options.hours,
    deadlineWindowDays: options.deadlineWindowDays,
  });
}
