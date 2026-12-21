import type { Kysely } from "kysely";
import { currentDay } from "@sharadox/work-web-library/work";
import { selectFeed } from "@sharadox/work-web-library/feed-order";
import { readFeedTasks } from "@sharadox/work-web-library/feed-task-read";
import type { Feed } from "@sharadox/work-web-library/feed-order/type";
import type { FeedReadInput } from "@sharadox/work-web-library/feed-read/type";
import type { FeedOptions } from "@sharadox/work-web-library/feed-task-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * A person's feed (`selectFeed` over `readFeedTasks`): Now (started, then ready), Next (blocked, and scheduled within
 * `showUpcomingDays`), On Hold and Assigned to Others, in the plan's order, optionally filtered, today being the
 * options' day in the company's time zone.
 *
 * @example
 * const { now, next } = await readFeed(database, { accountId, roleIds }, options);
 */
export async function readFeed(
  database: Kysely<WorkDatabase>,
  { accountId, roleIds, filter }: FeedReadInput,
  options: FeedOptions,
): Promise<Feed> {
  const tasks = await readFeedTasks(database, options);
  return selectFeed(tasks, {
    accountId,
    roleIds,
    filter,
    today: currentDay(options),
    deadlineWindowDays: options.deadlineWindowDays,
    showUpcomingDays: options.showUpcomingDays,
  });
}
