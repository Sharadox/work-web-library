/** A locked job's facts. */
export interface LockedJob {
  id: string;
  title: string;
  /** `job_canceled`. */
  canceled: boolean;
  /** `job_closed`. */
  closed: boolean;
  /** `job_delivered`. */
  delivered: boolean;
  /** One of its quotations is accepted. */
  accepted: boolean;
  /** One of its quotations was ever sent. */
  quoted: boolean;
}
