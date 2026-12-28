import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { acceptQuotation } from "@sharadox/work-web-library/quotation-accept";
import { declineQuotation } from "@sharadox/work-web-library/quotation-decline";
import { readQuotation } from "@sharadox/work-web-library/quotation-read";
import { recordQuotationView } from "@sharadox/work-web-library/quotation-view-record";
import { createTestQuotation } from "@sharadox/work-web-library/test-quotation";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };
const euros = (amount: number) => createMoney(amount, "EUR");

test("reads a quotation's lines, discounts, taxes, totals, file, terms, facts, views and acceptance proof", async () => {
  const job = await createTestQuotationJob(memory.database, {
    items: [
      {
        description: "Sofá",
        quantity: 1,
        unitAmount: 85000,
        discounts: [{ description: "Cliente antigo", basisPoints: 1000 }],
      },
      { description: "Tecido", quantity: "2.5", unitAmount: 2000, unit: "meter" },
      { description: "Painel", quantity: 2, unitAmount: 1000, taxBasisPoints: 600, unit: "square-meter" },
    ],
    discounts: [{ description: "Desconto de amigo", amount: 1500 }],
  });
  const { quotationId, termsSha256, pdfSha256, fileId } = await createTestQuotation(memory.database, options, {
    jobId: job.jobId,
    sent: true,
  });
  await recordQuotationView(memory.database, { quotationId, ipHash: "d".repeat(64) });
  await recordQuotationView(memory.database, { quotationId, ipHash: "e".repeat(64) });
  const accountId = await memory.createAccount();
  const person = { name: "Ana Silva", identifier: "ana-silva", email: "ana@example.com" };
  await acceptQuotation(
    memory.database,
    {
      quotationId,
      accountId,
      person,
      typedName: "Ana Silva",
      ipAddress: "192.0.2.1",
      userAgent: "Firefox",
      earlyStart: true,
    },
    options,
  );
  const quotation = await readQuotation(memory.database, quotationId, options);
  expect(quotation).toMatchObject({
    id: quotationId,
    jobId: job.jobId,
    clientPartyId: job.clientPartyId,
    version: 1,
    number: "Q-2027-0001",
    validUntil: "2027-02-03",
    state: "accepted",
    createdAt: expect.any(Date),
    amount: euros(92000),
    discount: euros(8500),
    jobDiscount: euros(1500),
    file: { fileId, sha256: pdfSha256 },
    terms: {
      termsVersionId: expect.any(String),
      identifier: expect.any(String),
      localeIdentifier: "pt",
      sha256: termsSha256,
    },
    facts: {
      sentAt: expect.any(Date),
      acceptedAt: expect.any(Date),
      declinedAt: null,
      withdrawnAt: null,
      expiredAt: null,
    },
    declineReason: null,
    viewedCount: 2,
    lastViewedAt: expect.any(Date),
    acceptance: {
      typedName: "Ana Silva",
      ipAddress: "192.0.2.1",
      userAgent: "Firefox",
      termsSha256,
      pdfSha256,
      ...person,
      accountId,
      earlyStart: true,
      acceptedAt: expect.any(Date),
    },
  });
  expect(quotation!.net.amount + quotation!.tax.amount).toBe(quotation!.total.amount);
  expect(quotation!.total).toEqual(euros(92000 - 8500 - 1500));
  expect(quotation!.lines.map((line) => [line.description, line.quantity, line.unit])).toEqual([
    ["Sofá", "1", "piece"],
    ["Tecido", "2.5", "meter"],
    ["Painel", "2", "square-meter"],
  ]);
  // A sent quotation keeps the unit its lines were frozen with, whatever its item type becomes later.
  const { item_type_id: itemTypeId } = await memory.database
    .selectFrom("item")
    .select("item_type_id")
    .where("id", "=", job.itemIds[1]!)
    .executeTakeFirstOrThrow();
  await memory.database.transaction().execute(async (transaction) => {
    await transaction.deleteFrom("item_type_unit_meter").where("item_type_id", "=", itemTypeId).execute();
    await transaction.insertInto("item_type_unit_piece").values({ item_type_id: itemTypeId }).execute();
  });
  const again = await readQuotation(memory.database, quotationId, options);
  expect(again!.lines.map((line) => line.unit)).toEqual(["piece", "meter", "square-meter"]);
  expect(quotation!.lines[0]).toMatchObject({
    position: 0,
    itemId: job.itemIds[0],
    unitAmount: euros(85000),
    amount: euros(85000),
    discounts: [{ description: "Cliente antigo", amount: euros(8500) }],
    discount: euros(8500),
    taxBasisPoints: 2300,
  });
  const line = quotation!.lines[0]!;
  expect(line.net.amount + line.tax.amount).toBe(line.total.amount);
  expect(line.total.amount).toBe(85000 - 8500 - line.jobDiscount.amount);
  expect(quotation!.discounts).toEqual([{ description: "Desconto de amigo", amount: euros(1500) }]);
  expect(quotation!.taxes.map((rate) => rate.basisPoints)).toEqual([2300, 600]);
  const rate = quotation!.taxes[1]!;
  expect(rate.total.amount).toBe(rate.net.amount + rate.tax.amount);

  await memory.deleteAccount(accountId);
  expect((await readQuotation(memory.database, quotationId, options))!.acceptance).toMatchObject({
    accountId: null,
    name: "Ana Silva",
  });
});

test("reads a draft without file, terms or facts, a declined one with its reason, and nothing for a missing one", async () => {
  const draft = await createTestQuotation(memory.database, options, { terms: false, file: false });
  expect(await readQuotation(memory.database, draft.quotationId, options)).toMatchObject({
    state: "draft",
    file: null,
    terms: null,
    facts: { sentAt: null, acceptedAt: null },
    viewedCount: 0,
    lastViewedAt: null,
    acceptance: null,
    discounts: [],
  });
  const declined = await createTestQuotation(memory.database, options, { sent: true });
  await declineQuotation(memory.database, { quotationId: declined.quotationId, reasonText: "Caro" });
  expect(await readQuotation(memory.database, declined.quotationId, options)).toMatchObject({
    state: "declined",
    facts: { declinedAt: expect.any(Date) },
    declineReason: "Caro",
  });
  const accountId = await memory.createAccount();
  const plain = await createTestQuotation(memory.database, options, { sent: true });
  await acceptQuotation(
    memory.database,
    {
      quotationId: plain.quotationId,
      accountId,
      person: { name: "Rui", identifier: "rui", email: "rui@example.com" },
      typedName: "Rui",
      ipAddress: "192.0.2.2",
      userAgent: "Safari",
      earlyStart: false,
    },
    options,
  );
  expect((await readQuotation(memory.database, plain.quotationId, options))!.acceptance).toMatchObject({
    earlyStart: false,
  });
  expect(await readQuotation(memory.database, randomUUID(), options)).toBeNull();
});
