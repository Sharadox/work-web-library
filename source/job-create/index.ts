import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { nextNumber } from "@sharadox/work-web-library/number-next";
import { checkDate, checkPriority, checkText } from "@sharadox/work-web-library/value-check";
import { NOTE_MAXIMUM_LENGTH, TITLE_MAXIMUM_LENGTH, currentTime } from "@sharadox/work-web-library/work";
import type { JobCreateInput } from "@sharadox/work-web-library/job-create/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Creates a job for a client, all or nothing, and returns its id and number (the next of the options' job numbering,
 * `J-2027-0001`). Its address, first note, priority, start and deadline are written when given. Refuses
 * `title-invalid` (empty or over 200 characters), `note-invalid` (empty or over 10,000), `priority-invalid` and
 * `date-invalid`.
 *
 * @example
 * const { jobId, number } = await createJob(database, { clientPartyId, title: "Living Room Curtains" }, options);
 */
export async function createJob(
  database: Kysely<WorkDatabase>,
  input: JobCreateInput,
  options: WorkOptions,
): Promise<{ jobId: string; number: string }> {
  const title = checkText(input.title, TITLE_MAXIMUM_LENGTH, "title-invalid");
  const note = input.note === undefined ? undefined : checkText(input.note, NOTE_MAXIMUM_LENGTH, "note-invalid");
  const priority = input.priority === undefined ? undefined : checkPriority(input.priority);
  const startOn = input.startOn === undefined ? undefined : checkDate(input.startOn);
  const deadlineOn = input.deadlineOn === undefined ? undefined : checkDate(input.deadlineOn);
  return inTransaction(database, async (transaction) => {
    const number = await nextNumber(transaction, "job", options.numbering.job, {
      timeZone: options.timeZone,
      now: currentTime(options),
    });
    const { id: job_id } = await transaction
      .insertInto("job")
      .values({ client_party_id: input.clientPartyId, number, title })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (input.addressId !== undefined) {
      await transaction.insertInto("job_address").values({ job_id, address_id: input.addressId }).execute();
    }
    if (note !== undefined) await transaction.insertInto("job_note").values({ job_id, text: note }).execute();
    if (priority !== undefined)
      await transaction.insertInto("job_priority").values({ job_id, value: priority }).execute();
    if (startOn !== undefined)
      await transaction.insertInto("job_start").values({ job_id, starts_on: startOn }).execute();
    if (deadlineOn !== undefined) {
      await transaction.insertInto("job_deadline").values({ job_id, due_on: deadlineOn }).execute();
    }
    return { jobId: job_id, number };
  });
}
