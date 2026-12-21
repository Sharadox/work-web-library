import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createItemTasks } from "@sharadox/work-web-library/item-task-create";
import { createJobTasks } from "@sharadox/work-web-library/job-task-create";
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

const jobTasks = (jobId: string) =>
  memory.database
    .selectFrom("task_job")
    .innerJoin("task", "task.id", "task_job.task_id")
    .innerJoin("task_job_template_origin", "task_job_template_origin.task_id", "task.id")
    .leftJoin("task_after_items", "task_after_items.task_id", "task.id")
    .select(["task.id", "task.task_type_id", "task.position", "task_after_items.id as after_items"])
    .where("task_job.job_id", "=", jobId)
    .orderBy("task.position")
    .execute();

test("makes every active item's tasks and the job's tasks, the optional ones only when chosen", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const first = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  const canceled = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId, position: 1 });
  await sql`insert into item_canceled (item_id) values (${canceled})`.execute(database);
  const created = await createJobTasks(database, jobId);
  expect(created).toHaveLength(4);
  const tasks = await jobTasks(jobId);
  expect(tasks.map((task) => [task.task_type_id, task.position, task.after_items !== null])).toEqual([
    [configuration.deliveryTypeId, 0, true],
  ]);
  const itemTasks = await database.selectFrom("task_item").select("item_id").where("task_id", "in", created).execute();
  expect(itemTasks.every((row) => row.item_id === first)).toBe(true);
  expect(itemTasks).toHaveLength(3);

  const second = await createTestJob(database);
  await createTestItem(database, { jobId: second, itemTypeId: configuration.plainTypeId });
  await createJobTasks(database, second, { optionalKeys: ["installation"] });
  const [delivery, installation] = await jobTasks(second);
  expect([delivery!.task_type_id, installation!.task_type_id]).toEqual([
    configuration.deliveryTypeId,
    configuration.installationTypeId,
  ]);
  const dependency = await database
    .selectFrom("task_dependency")
    .select(["task_id", "required_task_id"])
    .where("task_id", "=", installation!.id)
    .execute();
  expect(dependency).toEqual([{ task_id: installation!.id, required_task_id: delivery!.id }]);
});

test("makes each job template's task once, and keeps tasks already made", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const itemId = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  await createItemTasks(database, itemId);
  expect(await createJobTasks(database, jobId)).toHaveLength(1);
  expect(await createJobTasks(database, jobId)).toEqual([]);
  const added = await createJobTasks(database, jobId, { optionalKeys: ["installation"] });
  expect(added).toHaveLength(1);
  const dependency = await database
    .selectFrom("task_dependency")
    .select("required_task_id")
    .where("task_id", "=", added[0]!)
    .execute();
  expect(dependency).toHaveLength(1);
});

test("an optional template left out leaves its dependents without that dependency", async () => {
  const { database } = memory;
  await sql`delete from job_task_template_optional where job_task_template_id = ${configuration.installationTemplateId}`.execute(
    database,
  );
  await sql`insert into job_task_template_optional (job_task_template_id) values (${configuration.deliveryTemplateId})`.execute(
    database,
  );
  try {
    const jobId = await createTestJob(database);
    const [installation] = await createJobTasks(database, jobId);
    const dependency = await database
      .selectFrom("task_dependency")
      .select("id")
      .where("task_id", "=", installation!)
      .execute();
    expect(dependency).toEqual([]);
    const [delivery] = await createJobTasks(database, jobId, { optionalKeys: ["delivery"] });
    const added = await database
      .selectFrom("task_dependency")
      .select(["task_id", "required_task_id"])
      .where("task_id", "=", installation!)
      .execute();
    expect(added).toEqual([{ task_id: installation!, required_task_id: delivery! }]);
  } finally {
    await sql`delete from job_task_template_optional where job_task_template_id = ${configuration.deliveryTemplateId}`.execute(
      database,
    );
    await sql`insert into job_task_template_optional (job_task_template_id) values (${configuration.installationTemplateId})`.execute(
      database,
    );
  }
});

test("refuses a job that isn't there", async () => {
  await expect(createJobTasks(memory.database, "01900000-0000-7000-8000-000000000000")).rejects.toThrow("job-missing");
});
