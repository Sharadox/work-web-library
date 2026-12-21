import type { JobFacts, JobState } from "@sharadox/work-web-library/job-state/type";

/** Every job state, in the order its rule is tried. */
export const JOB_STATES = [
  "canceled",
  "closed",
  "delivered",
  "in-progress",
  "booked",
  "accepted",
  "quoted",
  "draft",
] as const;

/**
 * A job's state from its facts, the first rule that holds: canceled, closed, delivered; with an accepted quotation,
 * in progress (a task started), booked (its start after today) or accepted; quoted (a sent quotation); otherwise
 * draft.
 *
 * @example
 * readJobState({ canceled: false, closed: false, delivered: false, quotationAccepted: true, quotationSent: false, taskStarted: false, startOn: "2027-02-01", today: "2027-01-04" }); // "booked"
 */
export function readJobState(facts: JobFacts): JobState {
  if (facts.canceled) return "canceled";
  if (facts.closed) return "closed";
  if (facts.delivered) return "delivered";
  if (facts.quotationAccepted) {
    if (facts.taskStarted) return "in-progress";
    return facts.startOn !== null && facts.startOn > facts.today ? "booked" : "accepted";
  }
  return facts.quotationSent ? "quoted" : "draft";
}
