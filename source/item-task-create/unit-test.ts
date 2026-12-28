import { afterAll, beforeAll, expect, test } from "vitest";
import { createItemTasks } from "@sharadox/work-web-library/item-task-create";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestItem,
  createTestJob,
  seedTaskConfiguration,
  type TaskConfiguration,
} from "@sharadox/work-web-library/test-fixture/task";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
let configuration: TaskConfiguration;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  configuration = await seedTaskConfiguration(memory);
});
afterAll(() => memory.close());

test("makes an item's tasks from its type's templates, with their positions, origins and dependencies", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const itemId = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  const taskIds = await createItemTasks(database, itemId);
  expect(taskIds).toHaveLength(3);
  const tasks = await database
    .selectFrom("task")
    .innerJoin("task_item", "task_item.task_id", "task.id")
    .innerJoin("task_template_origin", "task_template_origin.task_id", "task.id")
    .select(["task.id", "task.task_type_id", "task.position", "task_template_origin.task_template_id"])
    .where("task_item.item_id", "=", itemId)
    .orderBy("task.position")
    .execute();
  expect(tasks.map((task) => [task.task_type_id, task.position, task.task_template_id])).toEqual([
    [configuration.cuttingTypeId, 0, configuration.cuttingTemplateId],
    [configuration.sewingTypeId, 1, configuration.sewingTemplateId],
    [configuration.upholsteryTypeId, 2, configuration.upholsteryTemplateId],
  ]);
  expect(taskIds).toEqual(tasks.map((task) => task.id));
  const [cutting, sewing, upholstery] = tasks.map((task) => task.id);
  const dependencies = await database
    .selectFrom("task_dependency")
    .select(["task_id", "required_task_id"])
    .where("task_id", "in", taskIds)
    .orderBy("task_id")
    .execute();
  expect(dependencies.map((row) => [row.task_id, row.required_task_id]).sort()).toEqual(
    [
      [sewing, cutting],
      [upholstery, sewing],
    ].sort(),
  );
  const open = await database.selectFrom("task_open").select("task_id").where("task_id", "in", taskIds).execute();
  expect(open).toHaveLength(3);
});

test("makes nothing for an item that has tasks already, or whose type has no template", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const itemId = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  await createItemTasks(database, itemId);
  expect(await createItemTasks(database, itemId)).toEqual([]);
  const plainId = await createTestItem(database, { jobId, itemTypeId: configuration.plainTypeId, position: 1 });
  expect(await createItemTasks(database, plainId)).toEqual([]);
});

test("a type with one template makes one task, with no dependency", async () => {
  const { database } = memory;
  const itemTypeId = await database.transaction().execute(async (transaction) => {
    const { id } = await transaction
      .insertInto("item_type")
      .values({ identifier: "cushion", tax_rate_id: configuration.taxRateId })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto("item_type_unit_piece").values({ item_type_id: id }).execute();
    await transaction.insertInto("item_type_withdrawal_standard").values({ item_type_id: id }).execute();
    await transaction
      .insertInto("task_template")
      .values({ item_type_id: id, key: "sewing", task_type_id: configuration.sewingTypeId, position: 0 })
      .execute();
    return id;
  });
  const jobId = await createTestJob(database);
  const itemId = await createTestItem(database, { jobId, itemTypeId });
  expect(await createItemTasks(database, itemId)).toHaveLength(1);
});

test("refuses an item that isn't there", async () => {
  await expect(createItemTasks(memory.database, "01900000-0000-7000-8000-000000000000")).rejects.toThrow(
    "item-missing",
  );
});
