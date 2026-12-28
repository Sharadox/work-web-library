import type { FeedTask } from "@sharadox/work-web-library/feed-order/type";
import type { Weekday } from "@sharadox/time-web-library/zoned-time/type";

/** An open task of an accepted job, as the estimate needs it. */
export interface EstimateTask extends FeedTask {
  /** The tasks it depends on; those not given (finished, canceled) don't hold it back. */
  requiredTaskIds: readonly string[];
  /** Its task type's duration in minutes, 0 when absent (a started task is given half of it). */
  durationMinutes: number;
  /** When its materials are expected: null when they have arrived, a `yyyy-mm-dd` date, or "unknown" (7 days, uncertain). */
  materialExpectedOn: string | null;
  /** Its appointment's day, `yyyy-mm-dd`, or null. */
  appointmentOn: string | null;
}

/** Days a person doesn't work, both included. */
export interface WorkerAbsence {
  startsOn: string;
  endsOn: string;
}

/** A person who does tasks. */
export interface Worker {
  accountId: string;
  /** Their platform Roles. */
  roleIds: readonly string[];
  absences: readonly WorkerAbsence[];
}

/** What the estimate is computed with. */
export interface EstimateOptions {
  /** Today in the company's time zone, `yyyy-mm-dd`: nothing starts before it. */
  today: string;
  workers: readonly Worker[];
  /** The company's workdays. */
  workdays: readonly Weekday[];
  /** A workday's hours, `["09:00", "17:00"]`: each worker's capacity per workday. */
  hours: readonly [string, string];
  /** As in the feed's order. */
  deadlineWindowDays: number;
}

/** When a task is expected to be done. */
export interface TaskEstimate {
  startOn: string;
  finishOn: string;
}

/** When a job is expected to be done. */
export interface JobEstimate {
  jobId: string;
  /** Its last task's finish, a workday. */
  finishOn: string;
  /** Some material's arrival is unknown, or some task has nobody to do it: shown as "week of". */
  uncertain: boolean;
}

/** The estimate of every job and task given. */
export interface Estimate {
  /** By job id. */
  jobs: JobEstimate[];
  tasks: Map<string, TaskEstimate>;
}
