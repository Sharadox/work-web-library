import type { TaskState } from "@sharadox/work-web-library/task-state/type";
import type { TaskTransition, TaskTransitionRefusal } from "@sharadox/work-web-library/task-transition/type";

/** The states each transition is allowed from. */
export const TASK_TRANSITIONS = {
  start: ["ready"],
  finish: ["ready", "started"],
  hold: ["ready", "started", "scheduled", "blocked"],
  resume: ["on-hold"],
  reopen: ["finished"],
  cancel: ["on-hold", "started", "blocked", "scheduled", "ready"],
} as const satisfies Record<TaskTransition, readonly TaskState[]>;

/**
 * Whether a transition is allowed from a task's state: null when it is, else why not. Finishing a ready task also
 * writes `task_started`.
 *
 * @example
 * checkTaskTransition("ready", "start"); // null
 * checkTaskTransition("blocked", "start"); // "task-blocked"
 */
export function checkTaskTransition(state: TaskState, transition: TaskTransition): TaskTransitionRefusal | null {
  if ((TASK_TRANSITIONS[transition] as readonly TaskState[]).includes(state)) return null;
  if (state === "canceled") return "task-canceled";
  if (transition === "reopen") return "task-not-finished";
  if (state === "finished") return "task-finished";
  if (transition === "resume") return "task-not-on-hold";
  return `task-${state}` as TaskTransitionRefusal;
}
