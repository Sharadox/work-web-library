import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { firstPriority } from "@sharadox/work-web-library/feed-order";
import { readFeed } from "@sharadox/work-web-library/feed-read";
import { setTaskPriority } from "@sharadox/work-web-library/task-priority-set";
import { requireTask } from "@sharadox/work-web-library/task-require";
import type { FeedReadInput } from "@sharadox/work-web-library/feed-read/type";
import type { FeedOptions } from "@sharadox/work-web-library/feed-task-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * "Put First": sets a task's priority so that its P is one above the highest P of the other tasks in the person's
 * feed (Now, Next and On Hold; `firstPriority`, less its job's priority), in one transaction, and returns the
 * `task_priority` set. Throws `WorkRefusal("task-missing")`.
 *
 * @example
 * const value = await putTaskFirst(database, { taskId, accountId, roleIds }, options);
 */
export async function putTaskFirst(
  database: Kysely<WorkDatabase>,
  { taskId, accountId, roleIds }: FeedReadInput & { taskId: string },
  options: FeedOptions,
): Promise<number> {
  return inTransaction(database, async (transaction) => {
    const { jobId } = await requireTask(transaction, taskId, { lock: true });
    const feed = await readFeed(transaction, { accountId, roleIds }, options);
    const others = [...feed.now, ...feed.next, ...feed.onHold].filter((entry) => entry.task.id !== taskId);
    const job = await transaction
      .selectFrom("job_priority")
      .select("value")
      .where("job_id", "=", jobId)
      .executeTakeFirst();
    const value = firstPriority(others, job?.value ?? 0);
    await setTaskPriority(transaction, { taskId, value });
    return value;
  });
}
