import type { Kysely } from "kysely";
import { currentTime, REASON_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { runTaskTransition } from "@sharadox/work-web-library/task-transition-run";
import { checkText } from "@sharadox/work-web-library/value-check";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Puts a ready, started, scheduled or blocked task on hold with a reason (`task_hold`), stopping the timers running on
 * it now (resuming it starts the resumer's again). Throws
 * `WorkRefusal("reason-invalid")` (empty, or over 2,000 characters), `checkTaskTransition`'s identifier
 * (`task-on-hold`, `task-finished`, `task-canceled`) or `task-missing`.
 *
 * @example
 * await holdTask(database, { taskId, reason: "The client is away until March." }, options);
 */
export async function holdTask(
  database: Kysely<WorkDatabase>,
  { taskId, reason }: { taskId: string; reason: string },
  options: TaskOptions,
): Promise<void> {
  const reasonText = checkText(reason, REASON_MAXIMUM_LENGTH, "reason-invalid");
  await runTaskTransition(database, taskId, "hold", options, async (transaction) => {
    await transaction.insertInto("task_hold").values({ task_id: taskId, reason_text: reasonText }).execute();
    const running = await transaction
      .selectFrom("time_entry_running")
      .innerJoin("time_entry", "time_entry.id", "time_entry_running.time_entry_id")
      .select(["time_entry.id", "time_entry.created_at"])
      .where("time_entry.task_id", "=", taskId)
      .execute();
    const now = currentTime(options).getTime();
    for (const entry of running)
      await transaction
        .insertInto("time_entry_end")
        .values({
          time_entry_id: entry.id,
          ended_at: new Date(Math.max(now, new Date(entry.created_at).getTime() + 1)),
        })
        .execute();
  });
}
