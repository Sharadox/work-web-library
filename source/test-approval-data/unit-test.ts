import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("makes an accepted job with two priced items and their tasks", async () => {
  const job = await createTestApprovalJob(memory.database);
  const items = await memory.database
    .selectFrom("item")
    .innerJoin("item_price", "item_price.item_id", "item.id")
    .select(["item.id", "item_price.unit_amount"])
    .where("item.job_id", "=", job.jobId)
    .orderBy("item.position")
    .execute();
  expect(items.map((item) => [item.id, Number(item.unit_amount)])).toEqual([
    [job.itemIds[0], 5000],
    [job.itemIds[1], 3000],
  ]);
  const accepted = await memory.database
    .selectFrom("quotation_accepted")
    .innerJoin("quotation", "quotation.id", "quotation_accepted.quotation_id")
    .select("quotation.job_id")
    .where("quotation.job_id", "=", job.jobId)
    .execute();
  expect(accepted).toHaveLength(1);
});

test("makes a job not yet accepted, or canceled", async () => {
  const draft = await createTestApprovalJob(memory.database, { accepted: false, canceled: true });
  const quotations = await memory.database
    .selectFrom("quotation")
    .select("id")
    .where("job_id", "=", draft.jobId)
    .execute();
  expect(quotations).toEqual([]);
  const canceled = await memory.database
    .selectFrom("job_canceled")
    .select("id")
    .where("job_id", "=", draft.jobId)
    .execute();
  expect(canceled).toHaveLength(1);
});
