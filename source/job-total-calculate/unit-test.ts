import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { calculateJobTotals } from "@sharadox/work-web-library/job-total-calculate";
import { createTestQuotationJob } from "@sharadox/work-web-library/test-quotation-job";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const euros = (amount: number) => createMoney(amount, "EUR");

test("adds up the active items in order, with their discounts and the job's, tax taken out of the prices", async () => {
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
      { description: "Tecido", quantity: "2.5", unitAmount: 2000, unit: "meter" },
      { description: "Cancelado", quantity: 1, unitAmount: 99999, canceled: true },
      { description: "Livro", quantity: 1, unitAmount: 1000, taxBasisPoints: 600 },
      { description: "Pendente", quantity: 1, unitAmount: 99999, pendingChange: true },
    ],
    discounts: [
      { description: "Desconto de amigo", amount: 1500 },
      { description: "Campanha", basisPoints: 500 },
    ],
  });
  const totals = await calculateJobTotals(memory.database, jobId, EXAMPLE_WORK_OPTIONS);
  expect(totals.lines.map((line) => line.itemId)).toEqual([itemIds[0], itemIds[1], itemIds[3]]);
  expect(totals.lines[0]).toMatchObject({
    position: 0,
    description: "Sofá",
    quantity: "1",
    taxBasisPoints: 2300,
    unitAmount: euros(85000),
    amount: euros(85000),
    discounts: [
      { description: "Cliente antigo", basisPoints: 1000, amount: euros(8500) },
      { description: "Arredondamento", basisPoints: null, amount: euros(1000) },
    ],
    discount: euros(9500),
    jobDiscount: euros(5165),
    net: euros(57183),
    tax: euros(13152),
    total: euros(70335),
  });
  expect(totals.lines[1]).toMatchObject({ quantity: "2.5", amount: euros(5000), jobDiscount: euros(342) });
  expect(totals.lines[2]).toMatchObject({ taxBasisPoints: 600, net: euros(879), tax: euros(53), total: euros(932) });
  expect(totals.discounts).toMatchObject([
    { description: "Desconto de amigo", basisPoints: null, amount: euros(1500) },
    { description: "Campanha", basisPoints: 500, amount: euros(4075) },
  ]);
  expect(totals).toMatchObject({
    jobId,
    currency: "EUR",
    pricesIncludeTax: true,
    amount: euros(91000),
    discount: euros(9500),
    jobDiscount: euros(5575),
    net: euros(61849),
    tax: euros(14076),
    total: euros(75925),
    taxes: [
      { basisPoints: 2300, net: euros(60970), tax: euros(14023), total: euros(74993) },
      { basisPoints: 600, net: euros(879), tax: euros(53), total: euros(932) },
    ],
  });
});

test("adds tax on top when prices are without it, rounded per line or per rate", async () => {
  const { jobId } = await createTestQuotationJob(memory.database, {
    items: [
      { description: "Almofada", quantity: 1, unitAmount: 3 },
      { description: "Almofada", quantity: 1, unitAmount: 3 },
    ],
  });
  const net = { ...EXAMPLE_WORK_OPTIONS, pricesIncludeTax: false };
  expect(await calculateJobTotals(memory.database, jobId, net)).toMatchObject({
    net: euros(6),
    tax: euros(2),
    total: euros(8),
  });
  expect(await calculateJobTotals(memory.database, jobId, { ...net, taxRounding: "rate" })).toMatchObject({
    tax: euros(1),
    total: euros(7),
  });
});

test("an empty job adds up to zero", async () => {
  const { jobId } = await createTestQuotationJob(memory.database, { items: [] });
  expect(await calculateJobTotals(memory.database, jobId, EXAMPLE_WORK_OPTIONS)).toMatchObject({
    lines: [],
    discounts: [],
    total: euros(0),
    taxes: [],
  });
});

test("refuses an active item without a price, and a job that isn't there", async () => {
  const { jobId, itemIds } = await createTestQuotationJob(memory.database, {
    items: [
      { description: "Sofá", quantity: 1, unitAmount: 100 },
      { description: "Cadeira", quantity: 1 },
    ],
  });
  await expect(calculateJobTotals(memory.database, jobId, EXAMPLE_WORK_OPTIONS)).rejects.toMatchObject({
    reason: "item-unpriced",
    detail: { itemId: itemIds[1] },
  });
  await expect(calculateJobTotals(memory.database, randomUUID(), EXAMPLE_WORK_OPTIONS)).rejects.toMatchObject({
    reason: "job-missing",
  });
});
