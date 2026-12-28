import { sql, type Kysely } from "kysely";
import { addDays } from "@sharadox/time-web-library/day-add";
import { zonedTime } from "@sharadox/time-web-library/zoned-time";
import { checkDate } from "@sharadox/work-web-library/value-check";
import { currentTime } from "@sharadox/work-web-library/work";
import { selectTimeEntries, TIME_ENTRY_START, toTimeEntry } from "@sharadox/work-web-library/time-entry";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { TimeEntry, TimeEntryFilter } from "@sharadox/work-web-library/time-entry/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/**
 * The time entries matching every filter given (a task, a job, a staff member, the days in the company's time zone
 * they start on), the latest start first, each with its minutes (up to now for running ones). Throws
 * `WorkRefusal("date-invalid")` or `"date-range-invalid"` (`from` after `to`).
 *
 * @example
 * const entries = await listTimeEntries(database, { staffMemberId, from: "2027-01-01", to: "2027-01-31" }, options);
 */
export async function listTimeEntries(
  database: Kysely<WorkDatabase>,
  { taskId, jobId, staffMemberId, from, to }: TimeEntryFilter,
  options: Pick<WorkOptions, "now" | "timeZone">,
): Promise<TimeEntry[]> {
  if (from !== undefined) checkDate(from);
  if (to !== undefined) checkDate(to);
  if (from !== undefined && to !== undefined && from > to) throw new WorkRefusal("date-range-invalid");
  let query = selectTimeEntries(database);
  if (taskId) query = query.where("time_entry.task_id", "=", taskId);
  if (jobId) query = query.where(sql<string>`task_job_id(time_entry.task_id)`, "=", jobId);
  if (staffMemberId) query = query.where("time_entry.staff_member_id", "=", staffMemberId);
  if (from !== undefined) query = query.where(TIME_ENTRY_START, ">=", zonedTime(from, "00:00", options.timeZone));
  if (to !== undefined)
    query = query.where(TIME_ENTRY_START, "<", zonedTime(addDays(to, 1), "00:00", options.timeZone));
  const rows = await query.orderBy(TIME_ENTRY_START, "desc").orderBy("time_entry.id", "desc").execute();
  const now = currentTime(options);
  return rows.map((row) => toTimeEntry(row, now));
}
