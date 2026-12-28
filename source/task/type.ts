import type { Blocker, TaskState } from "@sharadox/work-web-library/task-state/type";

/** A task as lists show it. */
export interface TaskSummary {
  id: string;
  jobId: string;
  /** The item it belongs to, or null for a job task. */
  itemId: string | null;
  taskTypeId: string;
  position: number;
  /** A job task waiting for every active item's tasks (`task_after_items`). */
  afterItems: boolean;
  state: TaskState;
  /** What blocks it now: the work's blockers, then the other libraries'. */
  blockers: Blocker[];
  /** The latest of its job's start, its own start and its outside date, or null. */
  availableOn: string | null;
  /** Its own start (`task_start`), `yyyy-mm-dd`, or null. */
  startOn: string | null;
  /** Its own deadline (`task_deadline`), `yyyy-mm-dd`, or null. */
  deadline: string | null;
  /** Its own priority (`task_priority`), or null (0 in the feed). */
  priority: number | null;
  /** Its assignees' Accounts. */
  assigneeIds: string[];
  /** The tasks it depends on (`task_dependency`), whatever their state. */
  requiredTaskIds: string[];
  createdAt: Date;
}

/** When something happened to a task, and who did it (the acting Application Account, null for a system job). */
export interface TaskFact {
  at: Date;
  by: string | null;
}

/** A note on a task. */
export interface TaskNote {
  id: string;
  text: string;
  createdAt: Date;
  createdBy: string | null;
}

/** A task with everything about it. */
export interface TaskDetail extends TaskSummary {
  /** The item task template that made it, or null. */
  templateId: string | null;
  /** The job task template that made it, or null. */
  jobTemplateId: string | null;
  /** Its notes, oldest first. */
  notes: TaskNote[];
  started: TaskFact | null;
  finished: TaskFact | null;
  canceled: TaskFact | null;
  /** Its hold, with the reason, while on hold. */
  hold: (TaskFact & { reason: string }) | null;
  /** Each time it was reopened, with the reason, oldest first. */
  reopened: (TaskFact & { reason: string })[];
}

/** What a task belongs to: an item, or its job. */
export type TaskTarget = { itemId: string; jobId?: undefined } | { jobId: string; itemId?: undefined };
