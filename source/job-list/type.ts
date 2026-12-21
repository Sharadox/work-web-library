import type { PageInput } from "@sharadox/interface-web-library/page/type";
import type { JobState } from "@sharadox/work-web-library/job-state/type";

/** Which jobs to list, and which page. */
export interface JobListInput extends PageInput {
  /** Only jobs in this state. */
  state?: JobState;
  /** Only this client's jobs. */
  clientPartyId?: string;
  /** Words each found in the number or the title (case aside). */
  search?: string;
}
