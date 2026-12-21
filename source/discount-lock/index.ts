import type { Kysely } from "kysely";
import { lockItem } from "@sharadox/work-web-library/item-lock";
import { lockJob } from "@sharadox/work-web-library/job-lock";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Checks that what a discount is on may change, locking its job: an item as `lockItem` checks it, a job neither
 * canceled, closed nor accepted. Refuses `item-missing`, `job-missing`, `job-canceled`, `job-closed`,
 * `item-canceled`, `item-accepted` and `job-accepted`.
 *
 * @example
 * await lockDiscountTarget(transaction, { jobId });
 */
export async function lockDiscountTarget(
  database: Kysely<WorkDatabase>,
  target: { itemId: string } | { jobId: string },
): Promise<void> {
  if ("itemId" in target) {
    await lockItem(database, target.itemId);
    return;
  }
  const job = await lockJob(database, target.jobId);
  if (job.accepted) throw new WorkRefusal("job-accepted", { jobId: target.jobId });
}

/**
 * Finds a discount, locks what it is on (see `lockDiscountTarget`) and answers it. Refuses `discount-missing` and
 * what `lockDiscountTarget` refuses.
 *
 * @example
 * await lockDiscount(transaction, discountId);
 */
export async function lockDiscount(database: Kysely<WorkDatabase>, discountId: string): Promise<void> {
  const discount = await database
    .selectFrom("discount")
    .leftJoin("discount_item", "discount_item.discount_id", "discount.id")
    .leftJoin("discount_job", "discount_job.discount_id", "discount.id")
    .select(["discount_item.item_id", "discount_job.job_id"])
    .where("discount.id", "=", discountId)
    .executeTakeFirst();
  if (!discount) throw new WorkRefusal("discount-missing", { discountId });
  await lockDiscountTarget(
    database,
    discount.item_id === null ? { jobId: discount.job_id! } : { itemId: discount.item_id },
  );
}
