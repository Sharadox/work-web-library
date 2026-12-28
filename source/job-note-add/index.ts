import type { Kysely } from "kysely";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { checkText } from "@sharadox/work-web-library/value-check";
import { NOTE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Adds a note to a job, whatever its state (who wrote it is the transaction's actor, in `created_by`), and returns
 * its id. Refuses `note-invalid` (empty or over 10,000 characters) and `job-missing`.
 *
 * @example
 * const noteId = await addJobNote(database, { jobId, text: "The client prefers mornings." });
 */
export async function addJobNote(
  database: Kysely<WorkDatabase>,
  { jobId, text }: { jobId: string; text: string },
): Promise<string> {
  const note = checkText(text, NOTE_MAXIMUM_LENGTH, "note-invalid");
  return inTransaction(database, async (transaction) => {
    await lockJob(transaction, jobId, { open: false });
    const { id } = await transaction
      .insertInto("job_note")
      .values({ job_id: jobId, text: note })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  });
}
