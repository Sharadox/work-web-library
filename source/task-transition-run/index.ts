import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { requireTask } from "@sharadox/work-web-library/task-require";
import { readTaskStates } from "@sharadox/work-web-library/task-state-read";
import { checkTaskTransition } from "@sharadox/work-web-library/task-transition";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { TaskOptions, TaskStatus } from "@sharadox/work-web-library/task-state-read/type";
import type { TaskTransition } from "@sharadox/work-web-library/task-transition/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** The task a transition is about, as `write` gets it. */
export interface TransitionTask extends TaskStatus {
  taskId: string;
  jobId: string;
}

/**
 * Runs one transition of a task in a transaction: locks the task, reads its state (`readTaskStates`), refuses with
 * `checkTaskTransition`'s identifier when the transition isn't allowed, then lets `write` record its facts. Throws
 * `WorkRefusal("task-missing")` for a task that isn't there.
 *
 * @example
 * await runTaskTransition(database, taskId, "start", options, (transaction, { taskId }) =>
 *   transaction.insertInto("task_started").values({ task_id: taskId }).execute(),
 * );
 */
export async function runTaskTransition<Result>(
  database: Kysely<WorkDatabase>,
  taskId: string,
  transition: TaskTransition,
  options: TaskOptions,
  write: (transaction: Kysely<WorkDatabase>, task: TransitionTask) => Promise<Result>,
): Promise<Result> {
  return inTransaction(database, async (transaction) => {
    const { jobId } = await requireTask(transaction, taskId, { lock: true });
    const status = (await readTaskStates(transaction, [taskId], options)).get(taskId)!;
    const refusal = checkTaskTransition(status.state, transition);
    if (refusal) throw new WorkRefusal(refusal, { taskId, state: status.state });
    return write(transaction, { ...status, taskId, jobId });
  });
}
