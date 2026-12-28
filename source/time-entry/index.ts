import { sql, type Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { TimeEntry } from "@sharadox/work-web-library/time-entry/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** The most minutes one time entry typed in may have (a day). */
export const TIME_ENTRY_MINUTES_MAXIMUM = 1440;

/** A minute in milliseconds. */
const MINUTE = 60_000;

/** An entry's start: the start typed in, or when its timer started. */
export const TIME_ENTRY_START = sql<Date>`coalesce(time_entry_manual.started_at, time_entry.created_at)`;

/**
 * The query reading time entries (with their task's job, their staff member's name, and whether they are typed in,
 * ended, running or labor), for the time functions to narrow and turn into `TimeEntry`s with `toTimeEntry`.
 *
 * @example
 * const rows = await selectTimeEntries(database).where("time_entry.task_id", "=", taskId).execute();
 */
export function selectTimeEntries(database: Kysely<WorkDatabase>) {
  return database
    .selectFrom("time_entry")
    .innerJoin("staff_member", "staff_member.id", "time_entry.staff_member_id")
    .innerJoin("task", "task.id", "time_entry.task_id")
    .leftJoin("time_entry_manual", "time_entry_manual.time_entry_id", "time_entry.id")
    .leftJoin("time_entry_end", "time_entry_end.time_entry_id", "time_entry.id")
    .leftJoin("time_entry_running", "time_entry_running.time_entry_id", "time_entry.id")
    .leftJoin("task_type_labor", "task_type_labor.task_type_id", "task.task_type_id")
    .select([
      "time_entry.id",
      "time_entry.task_id",
      "time_entry.staff_member_id",
      "staff_member.name as staff_member_name",
      sql<string>`task_job_id(time_entry.task_id)`.as("job_id"),
      TIME_ENTRY_START.as("started_at"),
      "time_entry_manual.minutes as manual_minutes",
      "time_entry_end.ended_at",
      "time_entry_running.id as running_id",
      "task_type_labor.id as labor_id",
    ]);
}

/** A row of `selectTimeEntries`. */
export interface TimeEntryRow {
  id: string;
  task_id: string;
  staff_member_id: string;
  staff_member_name: string;
  job_id: string;
  started_at: Date;
  manual_minutes: number | null;
  ended_at: Date | null;
  running_id: string | null;
  labor_id: string | null;
}

/**
 * A row of `selectTimeEntries` as a `TimeEntry`, its minutes counted up to `now` while running.
 *
 * @example
 * const entries = rows.map((row) => toTimeEntry(row, currentTime(options)));
 */
export function toTimeEntry(row: TimeEntryRow, now: Date): TimeEntry {
  const startedAt = new Date(row.started_at);
  const manual = row.manual_minutes !== null;
  const endedAt = manual
    ? new Date(startedAt.getTime() + row.manual_minutes! * MINUTE)
    : row.ended_at && new Date(row.ended_at);
  const minutes = manual
    ? row.manual_minutes!
    : Math.max(0, Math.round(((endedAt ?? now).getTime() - startedAt.getTime()) / MINUTE));
  return {
    id: row.id,
    taskId: row.task_id,
    jobId: row.job_id,
    staffMemberId: row.staff_member_id,
    staffMemberName: row.staff_member_name,
    startedAt,
    endedAt,
    minutes,
    running: row.running_id !== null,
    manual,
    labor: row.labor_id !== null,
  };
}

/**
 * One time entry, or null.
 *
 * @example
 * const entry = await readTimeEntry(database, timeEntryId, currentTime(options));
 */
export async function readTimeEntry(
  database: Kysely<WorkDatabase>,
  timeEntryId: string,
  now: Date,
): Promise<TimeEntry | null> {
  const row = await selectTimeEntries(database).where("time_entry.id", "=", timeEntryId).executeTakeFirst();
  return row ? toTimeEntry(row, now) : null;
}

/**
 * Whether a task is finished or canceled (no timer starts on it).
 *
 * @example
 * if (await isTaskClosed(transaction, taskId)) throw new WorkRefusal("task-closed");
 */
export async function isTaskClosed(database: Kysely<WorkDatabase>, taskId: string): Promise<boolean> {
  const { rows } = await sql<{ closed: boolean }>`select
    exists (select 1 from task_finished where task_id = ${taskId})
    or exists (select 1 from task_canceled where task_id = ${taskId}) as closed`.execute(database);
  return rows[0]!.closed;
}

/**
 * Locks a staff member's row (so their timers start and stop one at a time), or throws
 * `WorkRefusal("staff-member-missing")`.
 *
 * @example
 * await lockStaffMember(transaction, staffMemberId);
 */
export async function lockStaffMember(database: Kysely<WorkDatabase>, staffMemberId: string): Promise<void> {
  const row = await database
    .selectFrom("staff_member")
    .select("id")
    .where("id", "=", staffMemberId)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw new WorkRefusal("staff-member-missing");
}

/**
 * Locks a task's row against being finished or canceled meanwhile, or throws `WorkRefusal("task-missing")`.
 *
 * @example
 * await lockTask(transaction, taskId);
 */
export async function lockTask(database: Kysely<WorkDatabase>, taskId: string): Promise<void> {
  const row = await database.selectFrom("task").select("id").where("id", "=", taskId).forShare().executeTakeFirst();
  if (!row) throw new WorkRefusal("task-missing");
}

/**
 * The minutes of an entry typed in, checked: whole, from 1 to 1440, ending no later than now. Throws
 * `WorkRefusal("time-entry-start-invalid")`, `"time-entry-minutes-invalid"` or `"time-entry-future"`.
 *
 * @example
 * checkManualTime(startedAt, 90, currentTime(options));
 */
export function checkManualTime(startedAt: Date, minutes: number, now: Date): void {
  if (Number.isNaN(startedAt.getTime())) throw new WorkRefusal("time-entry-start-invalid");
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > TIME_ENTRY_MINUTES_MAXIMUM)
    throw new WorkRefusal("time-entry-minutes-invalid");
  if (startedAt.getTime() + minutes * MINUTE > now.getTime()) throw new WorkRefusal("time-entry-future");
}
