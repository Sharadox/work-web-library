import type { Weekday } from "@sharadox/time-web-library/zoned-time/type";

/** A task as the backward pass needs it. */
export interface DeadlineTask {
  id: string;
  jobId: string;
  /** The tasks it depends on (`task_dependency.required_task_id`). */
  requiredTaskIds: readonly string[];
  /** Its task type's duration in minutes (`task_type_duration`), 0 when absent. */
  durationMinutes: number;
  /** Its own `task_deadline`, `yyyy-mm-dd`, or null. */
  deadline: string | null;
  /** Its job's `job_deadline`, `yyyy-mm-dd`, or null. */
  jobDeadline: string | null;
}

/** How deadlines are propagated. */
export interface DeadlinePropagateOptions {
  /** The company's workdays. */
  workdays: readonly Weekday[];
}
