import type { Money } from "@sharadox/money-web-library/money/type";
import type { JobState } from "@sharadox/work-web-library/job-state/type";

/** A job as lists show it. */
export interface JobSummary {
  id: string;
  number: string;
  title: string;
  clientPartyId: string;
  state: JobState;
  /** `job_priority`, or null. */
  priority: number | null;
  /** `job_start`, `yyyy-mm-dd`, or null. */
  startOn: string | null;
  /** `job_deadline`, or null. */
  deadlineOn: string | null;
  /** The finish date staff typed (`job_finish_estimate_manual`), or null. */
  finishEstimateOn: string | null;
  createdAt: Date;
}

/** A note on a job or a task. */
export interface WorkNote {
  id: string;
  text: string;
  createdAt: Date;
  createdBy: string | null;
}

/** A discount on an item or on the whole job: a percentage (basis points) or an amount, one of them. */
export interface Discount {
  id: string;
  description: string;
  basisPoints: number | null;
  amount: Money | null;
}

/** A job with its address, cancel reason, notes, job discounts and counts. */
export interface Job extends JobSummary {
  /** `job_address` (an address-web-library address), or null. */
  addressId: string | null;
  /** Why it was canceled, or null. */
  canceledReason: string | null;
  notes: WorkNote[];
  /** Its discounts on the whole job, oldest first. */
  discounts: Discount[];
  counts: {
    /** Items not canceled. */
    items: number;
    /** Its tasks (of its items and of the job). */
    tasks: number;
    /** Those neither finished nor canceled. */
    openTasks: number;
    quotations: number;
  };
}
