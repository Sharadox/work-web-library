import { sql, type Kysely } from "kysely";
import { readTaskSummaries } from "@sharadox/work-web-library/task-summary-read";
import type { TaskDetail, TaskFact } from "@sharadox/work-web-library/task/type";
import type { TaskOptions } from "@sharadox/work-web-library/task-state-read/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

const fact = (row: { created_at: Date; created_by: string | null } | undefined): TaskFact | null =>
  row ? { at: row.created_at, by: row.created_by } : null;

/**
 * One task with everything about it (`TaskDetail`): its summary (state from `readTaskState`, blockers, available
 * date, own start, deadline and priority, assignees, dependencies), the template that made it, its notes, and its facts
 * with their times and actors (started, finished, canceled, the hold and its reason, each reopening and its reason);
 * null when it isn't there.
 *
 * @example
 * const task = await readTask(database, taskId, options);
 */
export async function readTask(
  database: Kysely<WorkDatabase>,
  taskId: string,
  options: TaskOptions,
): Promise<TaskDetail | null> {
  const [summary] = await readTaskSummaries(database, [taskId], options);
  if (!summary) return null;
  const facts = (table: "task_started" | "task_finished" | "task_canceled") =>
    database.selectFrom(table).select(["created_at", "created_by"]).where("task_id", "=", taskId).executeTakeFirst();
  const origins = await sql<{ template_id: string | null; job_template_id: string | null }>`
    select
      (select task_template_id from task_template_origin where task_id = ${taskId}) as template_id,
      (select job_task_template_id from task_job_template_origin where task_id = ${taskId}) as job_template_id`.execute(
    database,
  );
  const notes = await database
    .selectFrom("task_note")
    .select(["id", "text", "created_at", "created_by"])
    .where("task_id", "=", taskId)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  const hold = await database
    .selectFrom("task_hold")
    .select(["reason_text", "created_at", "created_by"])
    .where("task_id", "=", taskId)
    .executeTakeFirst();
  const reopened = await database
    .selectFrom("task_reopened")
    .select(["reason_text", "created_at", "created_by"])
    .where("task_id", "=", taskId)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  return {
    ...summary,
    templateId: origins.rows[0]!.template_id,
    jobTemplateId: origins.rows[0]!.job_template_id,
    notes: notes.map((note) => ({
      id: note.id,
      text: note.text,
      createdAt: note.created_at,
      createdBy: note.created_by,
    })),
    started: fact(await facts("task_started")),
    finished: fact(await facts("task_finished")),
    canceled: fact(await facts("task_canceled")),
    hold: hold ? { ...fact(hold)!, reason: hold.reason_text } : null,
    reopened: reopened.map((row) => ({ ...fact(row)!, reason: row.reason_text })),
  };
}
