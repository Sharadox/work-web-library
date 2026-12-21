import type { Kysely } from "kysely";
import type { Blocker, TaskState } from "@sharadox/work-web-library/task-state/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** Reads other libraries' blockers (materials, payments, appointments) of the tasks given, by task id. */
export type OutsideBlockersRead = (
  database: Kysely<WorkDatabase>,
  taskIds: readonly string[],
) => Promise<Map<string, readonly Blocker[]>>;

/** Reads other libraries' dates (an appointment's day, `yyyy-mm-dd`) of the tasks given, by task id. */
export type OutsideDatesRead = (
  database: Kysely<WorkDatabase>,
  taskIds: readonly string[],
) => Promise<Map<string, string>>;

/** What the task functions need: the work's options and what other libraries know about tasks. */
export interface TaskOptions extends WorkOptions {
  /** Other libraries' blockers, merged after the work's own; none when absent. */
  readOutsideBlockers?: OutsideBlockersRead;
  /** Other libraries' dates, one of the dates the available date is the latest of; none when absent. */
  readOutsideDates?: OutsideDatesRead;
}

/** A task's state with what it was read from. */
export interface TaskStatus {
  state: TaskState;
  /** Every blocker that holds now: the work's, then the other libraries'. */
  blockers: Blocker[];
  /** The latest of `job_start`, `task_start` and the outside date, or null. */
  availableOn: string | null;
}
