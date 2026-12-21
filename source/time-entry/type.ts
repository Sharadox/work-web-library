/** Who worked on a task, from when, for how long: recorded by the timer or typed in afterwards. */
export interface TimeEntry {
  id: string;
  taskId: string;
  /** The job of the task (of its item, or the job's own task). */
  jobId: string;
  staffMemberId: string;
  /** The staff member's name, as kept for labor history. */
  staffMemberName: string;
  /** When the timer started, or the start typed in. */
  startedAt: Date;
  /** When it ended (the start plus its minutes for one typed in), or null while running. */
  endedAt: Date | null;
  /** Whole minutes (rounded), up to now for a running one. */
  minutes: number;
  /** Whether the timer is still running. */
  running: boolean;
  /** Whether it was typed in afterwards (its start and minutes are edited) rather than timed (its end is). */
  manual: boolean;
  /** Whether its task's type counts as labor (`task_type_labor`). */
  labor: boolean;
}

/** Which time entries a list holds: every filter given must match. */
export interface TimeEntryFilter {
  taskId?: string;
  jobId?: string;
  staffMemberId?: string;
  /** The first day (`yyyy-mm-dd`, the company's time zone) an entry may start on. */
  from?: string;
  /** The last day (`yyyy-mm-dd`, the company's time zone) an entry may start on. */
  to?: string;
}
