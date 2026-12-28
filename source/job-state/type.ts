/** A job's state, computed from its facts. */
export type JobState = "canceled" | "closed" | "delivered" | "in-progress" | "booked" | "accepted" | "quoted" | "draft";

/** The facts a job's state is read from. */
export interface JobFacts {
  /** `job_canceled`. */
  canceled: boolean;
  /** `job_closed`. */
  closed: boolean;
  /** `job_delivered`. */
  delivered: boolean;
  /** One of its quotations is accepted. */
  quotationAccepted: boolean;
  /** One of its quotations is sent (and neither accepted, declined, expired nor withdrawn). */
  quotationSent: boolean;
  /** Any of its tasks is started (or finished, which started it). */
  taskStarted: boolean;
  /** `job_start`'s date, `yyyy-mm-dd`, or null. */
  startOn: string | null;
  /** Today in the company's time zone, `yyyy-mm-dd`. */
  today: string;
}
