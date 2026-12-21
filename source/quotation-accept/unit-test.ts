import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { createTestQuotation } from "@sharadox/work-web-library/test-quotation";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };
const stateOf = async (quotationId: string) => (await findQuotation(memory.database, quotationId)).state;
import { acceptQuotation } from "@sharadox/work-web-library/quotation-accept";
import type { QuotationAcceptInput } from "@sharadox/work-web-library/quotation-accept/type";

const person = { name: "Ana Silva", identifier: "ana-silva", email: "ana@example.com" };
const proof = { typedName: " Ana Silva ", ipAddress: "192.0.2.1", userAgent: "Firefox", earlyStart: false };

test("accepts a sent quotation with its proof, calling onAccepted in the same transaction", async () => {
  const { quotationId, jobId, termsSha256, pdfSha256 } = await createTestQuotation(memory.database, options, {
    sent: true,
  });
  const accountId = await memory.createAccount();
  // The job's item has a type with one task template: accepting makes its task.
  const { item_type_id: itemTypeId, id: itemId } = await memory.database
    .selectFrom("item")
    .select(["item_type_id", "id"])
    .where("job_id", "=", jobId)
    .executeTakeFirstOrThrow();
  const { id: taskTypeId } = await memory.database
    .insertInto("task_type")
    .values({ identifier: `sewing-${randomUUID()}` })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("task_template")
    .values({ item_type_id: itemTypeId, key: "sewing", task_type_id: taskTypeId, position: 0 })
    .execute();
  const calls: unknown[] = [];
  const answer = await acceptQuotation(
    memory.database,
    { quotationId, accountId, person, ...proof, earlyStart: true },
    {
      ...options,
      onAccepted: async (transaction, accepted) => {
        calls.push(accepted);
        const fact = await transaction
          .selectFrom("quotation_accepted")
          .select("id")
          .where("quotation_id", "=", quotationId)
          .executeTakeFirst();
        expect(fact).toBeTruthy();
      },
    },
  );
  const tasks = await memory.database.selectFrom("task_item").select("task_id").where("item_id", "=", itemId).execute();
  expect(tasks).toHaveLength(1);
  expect(answer).toEqual({ quotationId, jobId, taskIds: [tasks[0]!.task_id] });
  expect(calls).toEqual([answer]);
  expect(await stateOf(quotationId)).toBe("accepted");
  const accepted = await memory.database
    .selectFrom("quotation_accepted")
    .innerJoin("quotation_accepted_by", "quotation_accepted_by.quotation_accepted_id", "quotation_accepted.id")
    .innerJoin(
      "quotation_accepted_account",
      "quotation_accepted_account.quotation_accepted_id",
      "quotation_accepted.id",
    )
    .innerJoin(
      "quotation_accepted_early_start",
      "quotation_accepted_early_start.quotation_accepted_id",
      "quotation_accepted.id",
    )
    .select([
      "typed_name",
      "ip_address",
      "user_agent",
      "terms_sha_256",
      "pdf_sha_256",
      "name",
      "identifier",
      "email",
      "account_id",
    ])
    .where("quotation_accepted.quotation_id", "=", quotationId)
    .executeTakeFirst();
  expect(accepted).toEqual({
    typed_name: "Ana Silva",
    ip_address: "192.0.2.1",
    user_agent: "Firefox",
    terms_sha_256: termsSha256,
    pdf_sha_256: pdfSha256,
    ...person,
    account_id: accountId,
  });
});

test("accepts on its last day without onAccepted or an early start, and rolls back when onAccepted throws", async () => {
  const lastDay = await createTestQuotation(memory.database, options, { validityDays: 0, sent: true });
  const accountId = await memory.createAccount();
  const input = (quotationId: string): QuotationAcceptInput => ({ quotationId, accountId, person, ...proof });
  const lateEvening = { ...options, now: () => new Date("2027-01-04T23:59:00Z") };
  await acceptQuotation(memory.database, input(lastDay.quotationId), lateEvening);
  expect(
    await memory.database
      .selectFrom("quotation_accepted_early_start")
      .innerJoin("quotation_accepted", "quotation_accepted.id", "quotation_accepted_early_start.quotation_accepted_id")
      .select("quotation_accepted_early_start.id")
      .where("quotation_accepted.quotation_id", "=", lastDay.quotationId)
      .execute(),
  ).toEqual([]);
  expect(await stateOf(lastDay.quotationId)).toBe("accepted");
  const failing = await createTestQuotation(memory.database, options, { sent: true });
  await expect(
    acceptQuotation(memory.database, input(failing.quotationId), {
      ...options,
      onAccepted: () => Promise.reject(new Error("task creation failed")),
    }),
  ).rejects.toThrow("task creation failed");
  expect(await stateOf(failing.quotationId)).toBe("sent");
});

test("refuses one past its day, not sent, without its file or terms, of a canceled job, or with a wrong proof", async () => {
  const accountId = await memory.createAccount();
  const refuse = (quotationId: string, reason: string, change: Partial<QuotationAcceptInput> = {}, at = options) =>
    expect(
      acceptQuotation(memory.database, { quotationId, accountId, person, ...proof, ...change }, at),
    ).rejects.toMatchObject({ reason });
  const late = await createTestQuotation(memory.database, options, { validityDays: 0, sent: true });
  await refuse(late.quotationId, "quotation-expired", {}, { ...options, now: () => new Date("2027-01-05T00:01:00Z") });
  await memory.database.insertInto("quotation_expired").values({ quotation_id: late.quotationId }).execute();
  await refuse(late.quotationId, "quotation-expired");
  const draft = await createTestQuotation(memory.database, options);
  await refuse(draft.quotationId, "quotation-not-sent");
  await refuse(randomUUID(), "quotation-missing");
  const withoutFile = await createTestQuotation(memory.database, options, { file: false, sent: true });
  await refuse(withoutFile.quotationId, "quotation-incomplete");
  const withoutTerms = await createTestQuotation(memory.database, options, { terms: false, sent: true });
  await refuse(withoutTerms.quotationId, "quotation-incomplete");
  const sent = await createTestQuotation(memory.database, options, { sent: true });
  await refuse(sent.quotationId, "acceptance-invalid", { typedName: "   " });
  await refuse(sent.quotationId, "account-missing", { accountId: randomUUID() });
  await memory.database.insertInto("job_canceled").values({ job_id: sent.jobId, reason_text: "Desistiu" }).execute();
  await refuse(sent.quotationId, "job-canceled");
  expect(await stateOf(sent.quotationId)).toBe("sent");
});
