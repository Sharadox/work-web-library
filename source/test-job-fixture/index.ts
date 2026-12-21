import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** A quotation's facts, as tests set them. */
export type QuotationFact = "sent" | "accepted" | "declined" | "expired" | "withdrawn";

/** A task's facts, as tests set them. */
export type TaskFact = "started" | "finished" | "canceled";

const HASH = "0".repeat(64);

/** An item type's unit, as tests name it. */
export type TestUnit = "piece" | "meter" | "square-meter";

/** A discount for a test: a percentage (basis points) or an amount (minor units). */
export type TestDiscount = { description: string; basisPoints: number } | { description: string; amount: number };

const UNIT_TABLES = {
  piece: "item_type_unit_piece",
  meter: "item_type_unit_meter",
  "square-meter": "item_type_unit_square_meter",
} as const;

const WITHDRAWAL_TABLES = {
  excluded: "item_type_withdrawal_excluded",
  service: "item_type_withdrawal_service",
  standard: "item_type_withdrawal_standard",
} as const;

/**
 * The id of the tax rate with these basis points (`rate-<basis points>`), made when missing, for tests.
 *
 * @example
 * const taxRateId = await addTestTaxRate(database, 2300);
 */
export function addTestTaxRate(database: Kysely<WorkDatabase>, basisPoints = 2300): Promise<string> {
  return inTransaction(database, async (transaction) => {
    const identifier = `rate-${basisPoints}`;
    const found = await transaction
      .selectFrom("tax_rate")
      .select("id")
      .where("identifier", "=", identifier)
      .executeTakeFirst();
    if (found) return found.id;
    const { id } = await transaction
      .insertInto("tax_rate")
      .values({ identifier, basis_points: basisPoints })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  });
}

/**
 * Adds an item type (a new identifier) of a tax rate, a unit (`piece` unless told), a withdrawal case (`excluded`
 * unless told) and a base price when given, for tests. Returns its id.
 *
 * @example
 * const itemTypeId = await addTestItemType(database, { taxRateId, basePrice: 10_000 });
 */
export function addTestItemType(
  database: Kysely<WorkDatabase>,
  {
    taxRateId,
    unit = "piece",
    withdrawal = "excluded",
    basePrice = null,
  }: { taxRateId: string; unit?: TestUnit; withdrawal?: keyof typeof WITHDRAWAL_TABLES; basePrice?: number | null },
): Promise<string> {
  return inTransaction(database, async (transaction) => {
    const { id } = await transaction
      .insertInto("item_type")
      .values({ identifier: `type-${randomUUID()}`, tax_rate_id: taxRateId })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto(UNIT_TABLES[unit]).values({ item_type_id: id }).execute();
    await transaction.insertInto(WITHDRAWAL_TABLES[withdrawal]).values({ item_type_id: id }).execute();
    if (basePrice !== null)
      await transaction.insertInto("item_type_base_price").values({ item_type_id: id, amount: basePrice }).execute();
    return id;
  });
}

/**
 * Adds a discount on an item (`item_id`) or on a job (`job_id`), of its kind, for tests. Returns its id.
 *
 * @example
 * await addTestDiscount(database, { description: "Friend", basisPoints: 1000 }, { job_id: jobId });
 */
export function addTestDiscount(
  database: Kysely<WorkDatabase>,
  discount: TestDiscount,
  target: { item_id: string } | { job_id: string },
): Promise<string> {
  return inTransaction(database, async (transaction) => {
    const { id } = await transaction
      .insertInto("discount")
      .values({ description: discount.description })
      .returning("id")
      .executeTakeFirstOrThrow();
    if ("item_id" in target)
      await transaction
        .insertInto("discount_item")
        .values({ discount_id: id, ...target })
        .execute();
    else
      await transaction
        .insertInto("discount_job")
        .values({ discount_id: id, ...target })
        .execute();
    if ("basisPoints" in discount)
      await transaction
        .insertInto("discount_percentage")
        .values({ discount_id: id, basis_points: discount.basisPoints })
        .execute();
    else await transaction.insertInto("discount_amount").values({ discount_id: id, amount: discount.amount }).execute();
    return id;
  });
}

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
  return inTransaction(database, async (transaction) => {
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
  return inTransaction(database, async (transaction) => {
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
  return inTransaction(database, async (transaction) => {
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
