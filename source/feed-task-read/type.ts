import type { Weekday } from "@sharadox/time-web-library/zoned-time/type";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";

/** What the feed and the estimate need besides the task options: the company's working week and its windows. */
export interface FeedOptions extends TaskOptions {
  /** The company's workdays: durations and deadlines count them. */
  workdays: readonly Weekday[];
  /** A workday's hours, `["09:00", "17:00"]`: each worker's capacity in the estimate. */
  hours: readonly [string, string];
  /** How many days before its deadline a task becomes urgent. */
  deadlineWindowDays: number;
  /** How many days ahead a scheduled task shows in Next. */
  showUpcomingDays: number;
}
