import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { freezeQuotation } from "@sharadox/work-web-library/quotation-freeze";
import { setSequence } from "@sharadox/work-web-library/sequence-set";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import { createTestTermsVersion } from "@sharadox/work-web-library/test-terms-version";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

// 23:30 UTC on 3 January is still the 3rd in Lisbon (winter, UTC).
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-03T23:30:00Z") };

test("freezes the job's active items, discounts, taxes and terms into a draft, the next version and number", async () => {
  const { jobId, itemIds } = await createTestQuotationJob(memory.database, {
    items: [
      {
        description: "Sofá",
        quantity: 1,
        unitAmount: 85000,
        discounts: [
          { description: "Cliente antigo", basisPoints: 1000 },
          { description: "Arredondamento", amount: 1000 },
        ],
      },
      { description: "Cancelado", quantity: 1, unitAmount: 5, canceled: true },
      { description: "Tecido", quantity: "2.5", unitAmount: 2000, unit: "meter" },
      { description: "Livro", quantity: 1, unitAmount: 1000, taxBasisPoints: 600 },
    ],
    discounts: [
      { description: "Desconto de amigo", amount: 1500 },
      { description: "Campanha", basisPoints: 500 },
    ],
  });
  const { termsVersionId } = await createTestTermsVersion(memory.database);
  const frozen = await freezeQuotation(memory.database, { jobId, validityDays: 30, termsVersionId }, options);
  expect(frozen).toEqual({
    quotationId: expect.any(String),
    version: 1,
    number: "Q-2027-0001",
    validUntil: "2027-02-02",
  });
  const quotationId = frozen.quotationId;
  const quotation = await memory.database
    .selectFrom("quotation")
    .select(["job_id", "net_amount", "tax_amount", "total_amount"])
    .where("id", "=", quotationId)
    .executeTakeFirstOrThrow();
  expect(quotation).toEqual({ job_id: jobId, net_amount: 61849, tax_amount: 14076, total_amount: 75925 });
  const lines = await memory.database
    .selectFrom("quotation_line")
    .select([
      "id",
      "position",
      "item_id",
      "description",
      sql<string>`quantity::text`.as("quantity"),
      "unit_amount",
      "gross_amount",
      "discount_amount",
      "job_discount_amount",
      "net_amount",
      "tax_rate_basis_points",
      "tax_amount",
    ])
    .where("quotation_id", "=", quotationId)
    .orderBy("position")
    .execute();
  expect(lines.map((line) => ({ ...line, id: undefined }))).toEqual([
    {
      position: 0,
      item_id: itemIds[0],
      description: "Sofá",
      quantity: "1.000",
      unit_amount: 85000,
      gross_amount: 85000,
      discount_amount: 9500,
      job_discount_amount: 5165,
      net_amount: 57183,
      tax_rate_basis_points: 2300,
      tax_amount: 13152,
    },
    {
      position: 1,
      item_id: itemIds[2],
      description: "Tecido",
      quantity: "2.500",
      unit_amount: 2000,
      gross_amount: 5000,
      discount_amount: 0,
      job_discount_amount: 342,
      net_amount: 3787,
      tax_rate_basis_points: 2300,
      tax_amount: 871,
    },
    {
      position: 2,
      item_id: itemIds[3],
      description: "Livro",
      quantity: "1.000",
      unit_amount: 1000,
      gross_amount: 1000,
      discount_amount: 0,
      job_discount_amount: 68,
      net_amount: 879,
      tax_rate_basis_points: 600,
      tax_amount: 53,
    },
  ]);
  expect(
    await memory.database
      .selectFrom("quotation_line_discount")
      .select(["position", "description", "amount"])
      .where("quotation_line_id", "=", lines[0]!.id)
      .orderBy("position")
      .execute(),
  ).toEqual([
    { position: 0, description: "Cliente antigo", amount: 8500 },
    { position: 1, description: "Arredondamento", amount: 1000 },
  ]);
  expect(
    await memory.database
      .selectFrom("quotation_discount")
      .select(["position", "description", "amount"])
      .where("quotation_id", "=", quotationId)
      .orderBy("position")
      .execute(),
  ).toEqual([
    { position: 0, description: "Desconto de amigo", amount: 1500 },
    { position: 1, description: "Campanha", amount: 4075 },
  ]);
  expect(
    await memory.database
      .selectFrom("quotation_tax")
      .select(["basis_points", "net_amount", "tax_amount"])
      .where("quotation_id", "=", quotationId)
      .orderBy("basis_points", "desc")
      .execute(),
  ).toEqual([
    { basis_points: 2300, net_amount: 60970, tax_amount: 14023 },
    { basis_points: 600, net_amount: 879, tax_amount: 53 },
  ]);
  expect(
    await memory.database
      .selectFrom("quotation_terms")
      .select("terms_version_id")
      .where("quotation_id", "=", quotationId)
      .executeTakeFirst(),
  ).toEqual({ terms_version_id: termsVersionId });

  const second = await freezeQuotation(memory.database, { jobId, validityDays: 0 }, options);
  expect(second).toMatchObject({ version: 2, number: "Q-2027-0002", validUntil: "2027-01-03" });
  expect(
    await memory.database
      .selectFrom("quotation_terms")
      .select("id")
      .where("quotation_id", "=", second.quotationId)
      .executeTakeFirst(),
  ).toBeUndefined();
});

test("refuses a missing, canceled, accepted or empty job, an unpriced item, missing terms and a bad validity", async () => {
  const refuse = (input: Parameters<typeof freezeQuotation>[1], reason: string) =>
    expect(freezeQuotation(memory.database, input, options)).rejects.toMatchObject({ reason });
  const priced = { items: [{ description: "Sofá", quantity: 1, unitAmount: 100 }] };
  await refuse({ jobId: randomUUID(), validityDays: 30 }, "job-missing");
  const canceled = await createTestQuotationJob(memory.database, { ...priced, canceled: true });
  await refuse({ jobId: canceled.jobId, validityDays: 30 }, "job-canceled");
  const empty = await createTestQuotationJob(memory.database, {
    items: [{ description: "Sofá", quantity: 1, unitAmount: 100, canceled: true }],
  });
  await refuse({ jobId: empty.jobId, validityDays: 30 }, "job-empty");
  const unpriced = await createTestQuotationJob(memory.database, { items: [{ description: "Sofá", quantity: 1 }] });
  await refuse({ jobId: unpriced.jobId, validityDays: 30 }, "item-unpriced");
  const job = await createTestQuotationJob(memory.database, priced);
  await refuse({ jobId: job.jobId, validityDays: 30, termsVersionId: randomUUID() }, "terms-missing");
  await refuse({ jobId: job.jobId, validityDays: -1 }, "validity-invalid");
  await refuse({ jobId: job.jobId, validityDays: 1.5 }, "validity-invalid");
  await refuse({ jobId: job.jobId, validityDays: 3651 }, "validity-invalid");

  const { quotationId } = await freezeQuotation(memory.database, { jobId: job.jobId, validityDays: 30 }, options);
  await memory.database.insertInto("quotation_sent").values({ quotation_id: quotationId }).execute();
  const { id } = await memory.database
    .insertInto("quotation_accepted")
    .values({
      quotation_id: quotationId,
      typed_name: "Ana",
      ip_address: "192.0.2.1",
      user_agent: "Test",
      terms_sha_256: "a".repeat(64),
      pdf_sha_256: "b".repeat(64),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(id).toBeTruthy();
  await refuse({ jobId: job.jobId, validityDays: 30 }, "job-accepted");
});

test("refuses a number already taken (a sequence set back) as a refusal with its database code", async () => {
  const { jobId } = await createTestQuotationJob(memory.database, {
    items: [{ description: "Sofá", quantity: 1, unitAmount: 100 }],
  });
  const running = {
    ...options,
    numbering: { ...options.numbering, quotation: { prefix: "N", yearly: false, digits: 1 } },
  };
  await freezeQuotation(memory.database, { jobId, validityDays: 30 }, running);
  await setSequence(memory.database, { identifier: "quotation", lastValue: 0 });
  await expect(freezeQuotation(memory.database, { jobId, validityDays: 30 }, running)).rejects.toMatchObject({
    reason: "quotation-number-taken",
    detail: { databaseErrorCode: "23505" },
  });
});
