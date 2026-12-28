import type { Kysely } from "kysely";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Deletes a note of a job. Refuses `note-missing` when the job has no such note.
 *
 * @example
 * await deleteJobNote(database, { jobId, noteId });
 */
export async function deleteJobNote(
  database: Kysely<WorkDatabase>,
  { jobId, noteId }: { jobId: string; noteId: string },
): Promise<void> {
  const { numDeletedRows } = await database
    .deleteFrom("job_note")
    .where("id", "=", noteId)
    .where("job_id", "=", jobId)
    .executeTakeFirst();
  if (numDeletedRows === 0n) throw new WorkRefusal("note-missing", { noteId });
}
