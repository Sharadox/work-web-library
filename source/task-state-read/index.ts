import { sql, type Kysely } from "kysely";
import { currentDay } from "@sharadox/work-web-library/work";
import { readTaskBlockers } from "@sharadox/work-web-library/task-blocker-read";
import { availableDate, readTaskState } from "@sharadox/work-web-library/task-state";
import type { Blocker } from "@sharadox/work-web-library/task-state/type";
import type {
  OutsideBlockersRead,
  OutsideDatesRead,
  TaskOptions,
  TaskStatus,
} from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Every blocker of the tasks given, by task id: the work's (`readTaskBlockers`), then the other libraries'
 * (`readOutsideBlockers`).
 *
 * @example
 * const blockers = await readAllTaskBlockers(database, taskIds, options.readOutsideBlockers);
 */
export async function readAllTaskBlockers(
  database: Kysely<WorkDatabase>,
  taskIds: readonly string[],
  readOutsideBlockers: OutsideBlockersRead | undefined,
): Promise<Map<string, Blocker[]>> {
  const blockers = await readTaskBlockers(database, taskIds);
  if (readOutsideBlockers && taskIds.length > 0)
    for (const [taskId, outside] of await readOutsideBlockers(database, taskIds))
      blockers.get(taskId)?.push(...outside);
  return blockers;
}

/**
 * The other libraries' dates of the tasks given (`readOutsideDates`), or none.
 *
 * @example
 * const dates = await readOutsideTaskDates(database, taskIds, options.readOutsideDates);
 */
export async function readOutsideTaskDates(
  database: Kysely<WorkDatabase>,
  taskIds: readonly string[],
  readOutsideDates: OutsideDatesRead | undefined,
): Promise<Map<string, string>> {
  return readOutsideDates && taskIds.length > 0 ? readOutsideDates(database, taskIds) : new Map();
}

/**
 * Each task's state (`readTaskState`) with its blockers and available date, by task id, for the tasks given that
 * exist: its facts, the work's and the other libraries' blockers, and the latest of its job's start, its own start and
 * its outside date (an appointment's day), today being the options' day in the company's time zone.
 *
 * @example
 * const status = (await readTaskStates(database, [taskId], options)).get(taskId); // { state: "ready", blockers: [], availableOn: null }
 */
export async function readTaskStates(
  database: Kysely<WorkDatabase>,
  taskIds: readonly string[],
  options: TaskOptions,
): Promise<Map<string, TaskStatus>> {
  const statuses = new Map<string, TaskStatus>();
  if (taskIds.length === 0) return statuses;
  const rows = await database
    .selectFrom("task")
    .leftJoin("task_start", "task_start.task_id", "task.id")
    .leftJoin("job_start", (join) => join.on("job_start.job_id", "=", sql<string>`task_job_id(task.id)`))
    .select(({ exists, selectFrom }) => [
      "task.id",
      sql<string | null>`to_char(task_start.starts_on, 'YYYY-MM-DD')`.as("task_starts_on"),
      sql<string | null>`to_char(job_start.starts_on, 'YYYY-MM-DD')`.as("job_starts_on"),
      exists(selectFrom("task_canceled").select("id").whereRef("task_canceled.task_id", "=", "task.id")).as("canceled"),
      exists(selectFrom("task_finished").select("id").whereRef("task_finished.task_id", "=", "task.id")).as("finished"),
      exists(selectFrom("task_hold").select("id").whereRef("task_hold.task_id", "=", "task.id")).as("on_hold"),
      exists(selectFrom("task_started").select("id").whereRef("task_started.task_id", "=", "task.id")).as("started"),
    ])
    .where("task.id", "in", taskIds)
    .execute();
  const ids = rows.map((row) => row.id);
  const blockers = await readAllTaskBlockers(database, ids, options.readOutsideBlockers);
  const dates = await readOutsideTaskDates(database, ids, options.readOutsideDates);
  const today = currentDay(options);
  for (const row of rows) {
    const taskBlockers = blockers.get(row.id)!;
    const availableOn = availableDate([row.job_starts_on, row.task_starts_on, dates.get(row.id) ?? null]);
    const state = readTaskState({
      canceled: Boolean(row.canceled),
      finished: Boolean(row.finished),
      onHold: Boolean(row.on_hold),
      started: Boolean(row.started),
      blockers: taskBlockers,
      availableOn,
      today,
    });
    statuses.set(row.id, { state, blockers: taskBlockers, availableOn });
  }
  return statuses;
}
