import type { TaskFacts, TaskState } from "@sharadox/work-web-library/task-state/type";

/** Every task state, in the order its rule is tried. */
export const TASK_STATES = ["canceled", "finished", "on-hold", "started", "blocked", "scheduled", "ready"] as const;

/**
 * A task's state from its facts, the first rule that holds: canceled, finished, on hold, started, blocked (a blocker
 * exists), scheduled (its available date is after today), otherwise ready.
 *
 * @example
 * readTaskState({ canceled: false, finished: false, onHold: false, started: false, blockers: [], availableOn: "2027-01-05", today: "2027-01-04" }); // "scheduled"
 */
export function readTaskState({
  canceled,
  finished,
  onHold,
  started,
  blockers,
  availableOn,
  today,
}: TaskFacts): TaskState {
  if (canceled) return "canceled";
  if (finished) return "finished";
  if (onHold) return "on-hold";
  if (started) return "started";
  if (blockers.length > 0) return "blocked";
  if (availableOn !== null && availableOn > today) return "scheduled";
  return "ready";
}

/**
 * A task's available date: the latest of the dates given (its job's start, its own start, its appointment's day), or
 * null when none is.
 *
 * @example
 * availableDate(["2027-01-05", null, "2027-02-01"]); // "2027-02-01"
 */
export function availableDate(dates: readonly (string | null)[]): string | null {
  let latest: string | null = null;
  for (const date of dates) if (date !== null && (latest === null || date > latest)) latest = date;
  return latest;
}
