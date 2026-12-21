/** What can be done to a task. */
export type TaskTransition = "start" | "finish" | "hold" | "resume" | "reopen" | "cancel";

/**
 * Why a transition is refused, named after the state in the way: `task-canceled`, `task-finished`, `task-started`,
 * `task-blocked`, `task-scheduled`, `task-on-hold`; `task-not-finished` (reopen), `task-not-on-hold` (resume).
 */
export type TaskTransitionRefusal =
  | "task-canceled"
  | "task-finished"
  | "task-started"
  | "task-blocked"
  | "task-scheduled"
  | "task-on-hold"
  | "task-not-finished"
  | "task-not-on-hold";
