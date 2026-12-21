import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_CONFIGURATION } from "@sharadox/work-web-library/work-configuration-example";
import { readWorkConfiguration } from "@sharadox/work-web-library/work-configuration-read";
import { writeWorkConfiguration } from "@sharadox/work-web-library/work-configuration-write";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";
import type { WorkConfiguration } from "@sharadox/work-web-library/work-configuration-write/type";

let memory: TestWorkDatabase;
let roleIds: Record<string, string>;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  roleIds = { workshop: await memory.createRole(), installer: await memory.createRole() };
});
afterAll(() => memory.close());
beforeEach(async () => {
  await sql`truncate job, task, item_type, task_type, tax_rate, job_task_template cascade`.execute(memory.database);
});

const write = (configuration: WorkConfiguration) => writeWorkConfiguration(memory.database, configuration, { roleIds });
const read = () => readWorkConfiguration(memory.database, { currency: "EUR", roleIds });
const example = EXAMPLE_WORK_CONFIGURATION;
const withItemTypes = (itemTypes: WorkConfiguration["itemTypes"]): WorkConfiguration => ({ ...example, itemTypes });

/** Adds a job with one item of a type (with or without a price, a manual mark, a sent quotation). */
async function addItem(
  itemType: string,
  { price, manual = false, quotation }: { price?: number; manual?: boolean; quotation?: "sent" | "declined" } = {},
) {
  const database = memory.database;
  const number = `J-${Math.random()}`;
  const job = await database
    .insertInto("job")
    .values({ client_party_id: crypto.randomUUID(), number, title: "Job" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const type = await database
    .selectFrom("item_type")
    .select(["id", "tax_rate_id"])
    .where("identifier", "=", itemType)
    .executeTakeFirstOrThrow();
  const item = await database
    .insertInto("item")
    .values({ job_id: job.id, item_type_id: type.id, position: 0, description: "Item", quantity: 1 })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (price !== undefined) {
    await database
      .insertInto("item_price")
      .values({ item_id: item.id, unit_amount: price, tax_rate_id: type.tax_rate_id })
      .execute();
  }
  if (manual) await database.insertInto("item_price_manual").values({ item_id: item.id }).execute();
  if (quotation) {
    const { id } = await database
      .insertInto("quotation")
      .values({
        job_id: job.id,
        version: 1,
        number,
        valid_until: "2027-02-01",
        net_amount: 0,
        tax_amount: 0,
        total_amount: 0,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await database.insertInto("quotation_sent").values({ quotation_id: id }).execute();
    if (quotation === "declined")
      await database.insertInto("quotation_declined").values({ quotation_id: id }).execute();
  }
  return item.id;
}

const priceOf = async (itemId: string) =>
  memory.database
    .selectFrom("item_price")
    .innerJoin("tax_rate", "tax_rate.id", "item_price.tax_rate_id")
    .select(["unit_amount", "tax_rate.identifier"])
    .where("item_id", "=", itemId)
    .executeTakeFirstOrThrow()
    .then(({ unit_amount, identifier }) => ({ unitAmount: Number(unit_amount), identifier }));

test("writes a configuration and reads it back", async () => {
  expect(await write(example)).toEqual({ kept: [] });
  const configuration = await read();
  expect(configuration.taxRates).toEqual(example.taxRates);
  expect(configuration.taskTypes).toEqual(example.taskTypes);
  expect(configuration.itemTypes).toEqual([{ ...example.itemTypes[0], taxRate: "standard-23" }, example.itemTypes[1]]);
  expect(configuration.jobTasks).toEqual(example.jobTasks);
  expect(configuration.defaultTaxRate).toBeUndefined();
});

test("writes the same configuration twice without changing anything", async () => {
  await write(example);
  const before = await memory.database.selectFrom("task_template").select(["id", "key"]).orderBy("key").execute();
  expect(await write(example)).toEqual({ kept: [] });
  expect(await memory.database.selectFrom("task_template").select(["id", "key"]).orderBy("key").execute()).toEqual(
    before,
  );
  expect(await read()).toEqual(await read());
});

test("updates rows by identifier: rates, flags, Roles, units, withdrawal cases, orders and dependencies", async () => {
  await write(example);
  const changed: WorkConfiguration = {
    taxRates: [{ identifier: "standard-23", basisPoints: 2200 }],
    taskTypes: [
      { identifier: "cut", roles: ["installer", "workshop"] },
      { identifier: "sew", roles: [], durationMinutes: 60, visit: true, beforeAcceptance: true },
      { identifier: "install", roles: ["installer"], labor: true },
    ],
    itemTypes: [
      {
        identifier: "curtain",
        unit: "square-meter",
        taxRate: "standard-23",
        withdrawal: "standard",
        tasks: [
          { key: "sew", taskType: "sew" },
          { key: "cut", taskType: "cut", after: ["sew"] },
        ],
      },
    ],
    jobTasks: [
      { key: "revisit", taskType: "install", optional: false },
      { key: "installation", taskType: "sew", after: ["revisit"], optional: true },
    ],
  };
  expect(await write(changed)).toEqual({ kept: [] });
  const configuration = await read();
  expect(configuration).toEqual(changed);
  await write({ ...changed, itemTypes: [{ ...changed.itemTypes[0]!, unit: "unit", withdrawal: "service" }] });
  expect((await read()).itemTypes[0]).toMatchObject({ unit: "unit", withdrawal: "service" });
});

test("deletes what is left out, unless other rows still need it, and answers what it kept", async () => {
  await write(example);
  const itemId = await addItem("curtain", { price: 12_000 });
  const template = await memory.database
    .selectFrom("task_template")
    .select("id")
    .where("key", "=", "sew")
    .executeTakeFirstOrThrow();
  const jobTemplate = await memory.database
    .selectFrom("job_task_template")
    .select(["id", "task_type_id"])
    .where("key", "=", "installation")
    .executeTakeFirstOrThrow();
  const addTask = (origin: "task_template_origin" | "task_job_template_origin", templateId: string) =>
    memory.database.transaction().execute(async (transaction) => {
      const { id: taskId } = await transaction
        .insertInto("task")
        .values({ task_type_id: jobTemplate.task_type_id, position: 0 })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction.insertInto("task_item").values({ task_id: taskId, item_id: itemId }).execute();
      if (origin === "task_template_origin") {
        await transaction.insertInto(origin).values({ task_id: taskId, task_template_id: templateId }).execute();
      } else {
        await transaction.insertInto(origin).values({ task_id: taskId, job_task_template_id: templateId }).execute();
      }
    });
  await addTask("task_template_origin", template.id);
  await addTask("task_job_template_origin", jobTemplate.id);

  // The curtain keeps only "cut"; "sew" made a task, so it stays; "check" goes. The service goes; its rate stays as
  // the curtain's no longer, but the item's price still names it.
  expect(
    await write({
      taxRates: [{ identifier: "reduced-6", basisPoints: 600 }],
      defaultTaxRate: "reduced-6",
      taskTypes: [{ identifier: "cut", roles: ["workshop"] }],
      itemTypes: [{ identifier: "curtain", withdrawal: "standard", tasks: [{ key: "cut", taskType: "cut" }] }],
      jobTasks: [],
    }),
  ).toEqual({
    kept: [
      { table: "job_task_template", identifier: "installation" },
      { table: "task_template", identifier: "curtain/sew" },
      { table: "task_type", identifier: "install" },
      { table: "task_type", identifier: "sew" },
      { table: "tax_rate", identifier: "standard-23" },
    ],
  });
  const configuration = await read();
  expect(configuration.itemTypes.map(({ identifier }) => identifier)).toEqual(["curtain"]);
  expect(configuration.itemTypes[0]!.tasks).toEqual([
    { key: "cut", taskType: "cut" },
    { key: "sew", taskType: "sew" },
  ]);
  expect(configuration.jobTasks).toEqual([
    { key: "installation", taskType: "install", after: "items-done", optional: false },
  ]);
  expect(configuration.taxRates.map(({ identifier }) => identifier)).toEqual(["standard-23", "reduced-6"]);

  // Without its tasks and its item, everything left out goes.
  await memory.database.deleteFrom("task").execute();
  await memory.database.deleteFrom("job").execute();
  expect(await write({ taxRates: [example.taxRates[1]!], taskTypes: [], itemTypes: [], jobTasks: [] })).toEqual({
    kept: [],
  });
  expect(await read()).toEqual({ taxRates: [example.taxRates[1]], taskTypes: [], itemTypes: [], jobTasks: [] });
});

test("keeps an item type its items still use, with its tax rate", async () => {
  await write(example);
  await addItem("service");
  expect(await write({ ...example, taxRates: [example.taxRates[0]!], itemTypes: [example.itemTypes[0]!] })).toEqual({
    kept: [
      { table: "item_type", identifier: "service" },
      { table: "tax_rate", identifier: "reduced-6" },
    ],
  });
});

test("copies a changed base price to items without a manual price, on jobs without an open or accepted quotation", async () => {
  await write(example);
  const plain = await addItem("curtain", { price: 12_000 });
  const manual = await addItem("curtain", { price: 9_000, manual: true });
  const sent = await addItem("curtain", { price: 12_000, quotation: "sent" });
  const declined = await addItem("curtain", { price: 12_000, quotation: "declined" });
  const unpriced = await addItem("service");
  const canceled = await addItem("curtain", { price: 12_000 });
  await memory.database.insertInto("item_canceled").values({ item_id: canceled }).execute();

  await write(
    withItemTypes([
      { ...example.itemTypes[0]!, basePrice: { amount: 15_000, currency: "EUR" }, taxRate: "reduced-6" },
      { ...example.itemTypes[1]!, basePrice: { amount: 5_000, currency: "EUR" } },
    ]),
  );
  expect(await priceOf(plain)).toEqual({ unitAmount: 15000, identifier: "reduced-6" });
  expect(await priceOf(manual)).toEqual({ unitAmount: 9000, identifier: "standard-23" });
  expect(await priceOf(sent)).toEqual({ unitAmount: 12000, identifier: "standard-23" });
  expect(await priceOf(declined)).toEqual({ unitAmount: 15000, identifier: "reduced-6" });
  expect(await priceOf(unpriced)).toEqual({ unitAmount: 5000, identifier: "reduced-6" });
  expect(await priceOf(canceled)).toEqual({ unitAmount: 12000, identifier: "standard-23" });

  // Taking the base price away leaves the prices as they are.
  await write(withItemTypes([{ ...example.itemTypes[0]!, basePrice: undefined }, example.itemTypes[1]!]));
  expect(await priceOf(plain)).toEqual({ unitAmount: 15000, identifier: "reduced-6" });
  expect((await read()).itemTypes[0]!.basePrice).toBeUndefined();
});

test("refuses what it can't write, writing nothing", async () => {
  const refuse = (configuration: WorkConfiguration, reason: string) =>
    expect(write(configuration)).rejects.toMatchObject({ reason });
  await refuse({ ...example, taskTypes: [{ identifier: "cut", roles: ["boss"] }] }, "role-unknown");
  await refuse(
    withItemTypes([{ ...example.itemTypes[0]!, tasks: [{ key: "a", taskType: "paint" }] }]),
    "task-type-unknown",
  );
  await refuse({ ...example, jobTasks: [{ key: "a", taskType: "paint", optional: false }] }, "task-type-unknown");
  await refuse(withItemTypes([{ ...example.itemTypes[1]!, taxRate: "zero" }]), "tax-rate-unknown");
  await refuse(
    { ...example, defaultTaxRate: undefined, itemTypes: [{ ...example.itemTypes[0]!, taxRate: undefined }] },
    "tax-rate-unknown",
  );
  await refuse(
    withItemTypes([
      {
        ...example.itemTypes[0]!,
        tasks: [
          { key: "a", taskType: "cut", after: ["b"] },
          { key: "b", taskType: "cut", after: ["a"] },
        ],
      },
    ]),
    "template-loop",
  );
  await refuse(
    withItemTypes([{ ...example.itemTypes[0]!, tasks: [{ key: "a", taskType: "cut", after: ["a"] }] }]),
    "template-loop",
  );
  await refuse(
    {
      ...example,
      jobTasks: [
        { key: "a", taskType: "cut", after: ["b"], optional: false },
        { key: "b", taskType: "cut", after: ["a"], optional: false },
      ],
    },
    "template-loop",
  );
  await refuse(
    withItemTypes([{ ...example.itemTypes[0]!, tasks: [{ key: "a", taskType: "cut", after: ["z"] }] }]),
    "template-unknown",
  );
  await refuse(
    { ...example, jobTasks: [{ key: "a", taskType: "cut", after: ["z"], optional: false }] },
    "template-unknown",
  );
  await refuse({ ...example, taxRates: [{ identifier: "Standard", basisPoints: 1 }] }, "identifier-invalid");
  await refuse(
    withItemTypes([{ ...example.itemTypes[0]!, tasks: [{ key: "A", taskType: "cut" }] }]),
    "identifier-invalid",
  );
  await refuse({ ...example, taxRates: [...example.taxRates, example.taxRates[0]!] }, "identifier-duplicate");
  await refuse(
    withItemTypes([
      {
        ...example.itemTypes[0]!,
        tasks: [
          { key: "a", taskType: "cut" },
          { key: "a", taskType: "sew" },
        ],
      },
    ]),
    "identifier-duplicate",
  );
  await refuse({ ...example, taxRates: [{ identifier: "high", basisPoints: 10_001 }] }, "tax-rate-invalid");
  await refuse({ ...example, taskTypes: [{ identifier: "cut", roles: [], durationMinutes: 0 }] }, "duration-invalid");
  await refuse(
    withItemTypes([{ ...example.itemTypes[0]!, basePrice: { amount: -1, currency: "EUR" } }]),
    "price-invalid",
  );
  expect(await read()).toEqual({ taxRates: [], taskTypes: [], itemTypes: [], jobTasks: [] });
});

test("lets what isn't a refusal through", async () => {
  const taskTypes = example.taskTypes.map((taskType) => ({ ...taskType, durationMinutes: 3_000_000_000 }));
  await expect(write({ ...example, taskTypes })).rejects.toMatchObject({ code: "22003" });
});

test("refuses a Role id the account system doesn't have", async () => {
  await expect(
    writeWorkConfiguration(memory.database, example, {
      roleIds: { workshop: crypto.randomUUID(), installer: roleIds.installer! },
    }),
  ).rejects.toMatchObject({ reason: "role-unknown" });
});

test("reads Role ids it can't name as ids, and item types without a currency's price", async () => {
  await write(example);
  const configuration = await readWorkConfiguration(memory.database, { currency: "EUR" });
  expect(configuration.taskTypes[0]!.roles).toEqual([roleIds.workshop]);
});
