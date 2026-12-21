import type { Blocker, OpenTaskState } from "@sharadox/work-web-library/task-state/type";

/** An open task as the feed reads it. */
export interface FeedTask {
  id: string;
  jobId: string;
  /** The job's number (`LPD-2027-0001`), the order's sixth key. */
  jobNumber: string;
  /** The job's client Party. */
  clientId: string;
  /** The item it belongs to, or null for a job task. */
  itemId: string | null;
  /** The item's position, or null for a job task (job tasks come after the items). */
  itemPosition: number | null;
  /** The task's position. */
  position: number;
  taskTypeId: string;
  /** The Roles performing its task type (`task_type_role`). */
  roleIds: readonly string[];
  /** Its assignees (`task_assignee`); with any, only they have it in their feed. */
  assigneeIds: readonly string[];
  /** Its state (`readTaskState`). */
  state: OpenTaskState;
  /** `job_priority`, 0 when absent. */
  jobPriority: number;
  /** `task_priority`, 0 when absent. */
  taskPriority: number;
  /** D, the effective deadline (`propagateDeadlines`), `yyyy-mm-dd`, or null. */
  deadline: string | null;
  /** When the job's quotation was accepted, or null. */
  acceptedAt: Date | null;
  /** When the job's open quotation was sent, or null. */
  sentAt: Date | null;
  /** When the job was created. */
  jobCreatedAt: Date;
  /** Its available date, `yyyy-mm-dd`, or null. */
  availableOn: string | null;
  /** What blocks it now. */
  blockers: readonly Blocker[];
  /** Its task type may be done before the quotation is accepted (`task_type_before_acceptance`). */
  beforeAcceptance: boolean;
  /** Its job has an accepted quotation. */
  jobAccepted: boolean;
}

/** A task in a feed, with what the feed computed for it. */
export interface FeedEntry {
  task: FeedTask;
  /** P: `jobPriority + taskPriority`. */
  priority: number;
  /** D, the effective deadline, or null. */
  deadline: string | null;
  /** U = 0: D is set and at most `deadlineWindowDays` away (overdue included). */
  urgent: boolean;
  /** What blocks it. */
  blockers: readonly Blocker[];
}

/** How the order is computed. */
export interface FeedOrderOptions {
  /** Today in the company's time zone, `yyyy-mm-dd`. */
  today: string;
  /** How many days before its deadline a task becomes urgent. */
  deadlineWindowDays: number;
}

/** What a feed may be narrowed to (kept in the URL); every list given must match. */
export interface FeedFilter {
  taskTypeIds?: readonly string[];
  /** Tasks whose task type one of these Roles performs. */
  roleIds?: readonly string[];
  jobIds?: readonly string[];
  clientIds?: readonly string[];
  /** Tasks that could be worked on this day or later: whose deadline, if any, isn't before it. */
  from?: string;
  /** Tasks that could be worked on this day or earlier: available (or today, when not delayed) by then. */
  to?: string;
}

/** Whose feed, and how. */
export interface FeedSelectOptions extends FeedOrderOptions {
  /** The person's Account. */
  accountId: string;
  /** The person's platform Roles. */
  roleIds: readonly string[];
  /** How many days ahead a scheduled task shows in Next. */
  showUpcomingDays: number;
  filter?: FeedFilter;
}

/** A person's feed. */
export interface Feed {
  /** Started tasks, then ready ones, in the order of the keys. */
  now: FeedEntry[];
  /** Blocked tasks and scheduled ones within `showUpcomingDays`, by the earliest date they could become ready. */
  next: FeedEntry[];
  /** Tasks on hold, in the order of the keys. */
  onHold: FeedEntry[];
  /** Tasks of the person's Roles assigned to someone else, by job number and position (priority ignored). */
  assignedToOthers: FeedEntry[];
}
