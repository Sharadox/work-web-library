import type { Kysely } from "kysely";
import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { NOTE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { checkTaskText } from "@sharadox/work-web-library/task-value-check";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Adds a note to a task (who wrote it is the transaction's actor, in `created_by`) and returns its id. Throws
 * `WorkRefusal("note-invalid")` (empty, or over 10,000 characters) or `task-missing`.
 *
 * @example
 * const noteId = await addTaskNote(database, { taskId, text: "Use the blue thread." });
 */
export async function addTaskNote(
  database: Kysely<WorkDatabase>,
  { taskId, text }: { taskId: string; text: string },
): Promise<string> {
  const note = checkTaskText(text, NOTE_MAXIMUM_LENGTH, "note-invalid");
  try {
    const { id } = await database
      .insertInto("task_note")
      .values({ task_id: taskId, text: note })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  } catch (error) {
    if (databaseErrorCode(error) === "23503") throw new WorkRefusal("task-missing", { taskId });
    throw error;
  }
}
