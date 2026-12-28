import { afterAll, beforeAll, expect, test } from "vitest";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { checkQuotationFacts } from "@sharadox/work-web-library/quotation-fact-check";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("checks the quotation facts at once, inside the transaction, and defers them again", async () => {
  const { jobId } = await createTestQuotationJob(memory.database, { items: [] });
  const quotation = (version: number) =>
    memory.database
      .insertInto("quotation")
      .values({
        job_id: jobId,
        version,
        number: `F-${version}`,
        valid_until: "2027-02-03",
        net_amount: 0,
        tax_amount: 0,
        total_amount: 0,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
  const first = await quotation(1);
  const second = await quotation(2);
  await expect(
    inTransaction(memory.database, async (transaction) => {
      await transaction.insertInto("quotation_sent").values({ quotation_id: first.id }).execute();
      await transaction.insertInto("quotation_sent").values({ quotation_id: second.id }).execute();
      await checkQuotationFacts(transaction);
      throw new Error("not reached");
    }),
  ).rejects.toThrow("a job has one open quotation at a time");
  await inTransaction(memory.database, async (transaction) => {
    await checkQuotationFacts(transaction);
    // Deferred again: a fact written before the one that makes it right still commits.
    await transaction.insertInto("quotation_sent").values({ quotation_id: first.id }).execute();
    await transaction.insertInto("quotation_sent").values({ quotation_id: second.id }).execute();
    await transaction.insertInto("quotation_withdrawn").values({ quotation_id: first.id }).execute();
  });
});
