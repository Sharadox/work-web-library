import type { WorkRefusalDetail } from "@sharadox/work-web-library/work-refusal/type";

/**
 * What a work function throws when it refuses: an expected answer for the caller (an API's 400 or 409, a screen's
 * notification), never a crash. `reason` is a kebab-case identifier (`job-missing`, `task-not-ready`…) that the
 * words translate; `detail` names what it is about.
 *
 * @example
 * throw new WorkRefusal("task-not-ready", { state: "blocked" });
 */
export class WorkRefusal<Reason extends string = string> extends Error {
  readonly reason: Reason;
  readonly detail: WorkRefusalDetail;
  constructor(reason: Reason, detail: WorkRefusalDetail = {}) {
    super(reason);
    this.name = "WorkRefusal";
    this.reason = reason;
    this.detail = detail;
  }
}

/**
 * Whether something thrown is a `WorkRefusal`.
 *
 * @example
 * if (isWorkRefusal(error)) return { refused: error.reason };
 */
export function isWorkRefusal(error: unknown): error is WorkRefusal {
  return error instanceof WorkRefusal;
}
