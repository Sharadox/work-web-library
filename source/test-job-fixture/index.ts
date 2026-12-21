import type { Kysely } from "kysely";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** A quotation's facts, as tests set them. */
export type QuotationFact = "sent" | "accepted" | "declined" | "expired" | "withdrawn";

/** A task's facts, as tests set them. */
export type TaskFact = "started" | "finished" | "canceled";

const HASH = "0".repeat(64);

/**
 * Adds a quotation to a job with the facts given (written directly, without the quotation functions), for tests of
 * what a job's quotations change. Returns its id.
 *
 * @example
 * await addTestQuotation(database, jobId, ["sent", "accepted"]);
 */
export function addTestQuotation(
  database: Kysely<WorkDatabase>,
  jobId: string,
  facts: readonly QuotationFact[] = [],
): Promise<string> {
  return database.transaction().execute(async (transaction) => {
    const { count } = await transaction
      .selectFrom("quotation")
      .select((expression) => expression.fn.countAll<string>().as("count"))
      .where("job_id", "=", jobId)
      .executeTakeFirstOrThrow();
    const { id } = await transaction
      .insertInto("quotation")
      .values({
        job_id: jobId,
        version: Number(count) + 1,
        number: `Q-${crypto.randomUUID()}`.slice(0, 40),
        valid_until: "2099-12-31",
        net_amount: 0,
        tax_amount: 0,
        total_amount: 0,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const quotation_id = id;
    if (facts.includes("sent")) await transaction.insertInto("quotation_sent").values({ quotation_id }).execute();
    if (facts.includes("accepted")) {
      await transaction
        .insertInto("quotation_accepted")
        .values({
          quotation_id,
          typed_name: "Ana",
          ip_address: "127.0.0.1",
          user_agent: "test",
          terms_sha_256: HASH,
          pdf_sha_256: HASH,
        })
        .execute();
    }
    if (facts.includes("declined"))
      await transaction.insertInto("quotation_declined").values({ quotation_id }).execute();
    if (facts.includes("expired")) await transaction.insertInto("quotation_expired").values({ quotation_id }).execute();
    if (facts.includes("withdrawn"))
      await transaction.insertInto("quotation_withdrawn").values({ quotation_id }).execute();
    return id;
  });
}

/**
 * Adds a task to a job (`jobId`: a job-level task) or to an item (`itemId`) of a task type, with the facts given,
 * written directly, for tests. Returns its id.
 *
 * @example
 * await addTestTask(database, { jobId }, taskTypeId, ["started"]);
 */
export function addTestTask(
  database: Kysely<WorkDatabase>,
  target: { jobId: string } | { itemId: string },
  taskTypeId: string,
  facts: readonly TaskFact[] = [],
): Promise<string> {
  return database.transaction().execute(async (transaction) => {
    const { id: task_id } = await transaction
      .insertInto("task")
      .values({ task_type_id: taskTypeId, position: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    if ("jobId" in target) {
      await transaction.insertInto("task_job").values({ task_id, job_id: target.jobId }).execute();
    } else {
      await transaction.insertInto("task_item").values({ task_id, item_id: target.itemId }).execute();
    }
    if (facts.includes("started")) await transaction.insertInto("task_started").values({ task_id }).execute();
    if (facts.includes("finished")) await transaction.insertInto("task_finished").values({ task_id }).execute();
    if (facts.includes("canceled")) await transaction.insertInto("task_canceled").values({ task_id }).execute();
    return task_id;
  });
}

/**
 * Adds an approval of a job (a material approval), sent when asked, for tests. Returns its id.
 *
 * @example
 * await addTestApproval(database, jobId, { sent: true });
 */
export function addTestApproval(
  database: Kysely<WorkDatabase>,
  jobId: string,
  { sent = false, approved = false }: { sent?: boolean; approved?: boolean } = {},
): Promise<string> {
  return database.transaction().execute(async (transaction) => {
    const { id: approval_id } = await transaction
      .insertInto("approval")
      .values({ job_id: jobId, title: "Fabric" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto("approval_material").values({ approval_id }).execute();
    if (sent) await transaction.insertInto("approval_sent").values({ approval_id }).execute();
    if (approved) {
      await transaction
        .insertInto("approval_approved")
        .values({ approval_id, ip_address: "127.0.0.1", user_agent: "test" })
        .execute();
    }
    return approval_id;
  });
}
