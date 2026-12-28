import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createItemTasks } from "@sharadox/work-web-library/item-task-create";
import { createJobTasks } from "@sharadox/work-web-library/job-task-create";
import { readTaskBlockers } from "@sharadox/work-web-library/task-blocker-read";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestItem,
  createTestJob,
  runSql,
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

const finish = (taskId: string) =>
  runSql(
    memory.database,
    sql`insert into task_started (task_id) values (${taskId})`,
    sql`insert into task_finished (task_id) values (${taskId})`,
  );

test("a required task neither finished nor canceled blocks", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const itemId = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  const [cutting, sewing, upholstery] = await createItemTasks(database, itemId);
  let blockers = await readTaskBlockers(database, [cutting!, sewing!, upholstery!]);
  expect(blockers.get(cutting!)).toEqual([]);
  expect(blockers.get(sewing!)).toEqual([{ kind: "dependency", subjectId: cutting, expectedOn: null }]);
  expect(blockers.get(upholstery!)).toEqual([{ kind: "dependency", subjectId: sewing, expectedOn: null }]);
  await runSql(
    database,
    sql`insert into task_started (task_id) values (${cutting})`,
    sql`insert into task_finished (task_id) values (${cutting})`,
  );
  await sql`insert into task_canceled (task_id) values (${sewing})`.execute(database);
  blockers = await readTaskBlockers(database, [sewing!, upholstery!]);
  expect(blockers.get(upholstery!)).toEqual([]);
  expect([...blockers.keys()]).toEqual([sewing, upholstery]);
});

test("a task after the items waits for every open task of the active items", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const first = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  const canceled = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId, position: 1 });
  await createItemTasks(database, canceled);
  await sql`insert into item_canceled (item_id) values (${canceled})`.execute(database);
  const created = await createJobTasks(database, jobId);
  const [cutting, sewing, upholstery, delivery] = created;
  expect((await readTaskBlockers(database, [delivery!])).get(delivery!)).toEqual([
    { kind: "dependency", subjectId: cutting, expectedOn: null },
    { kind: "dependency", subjectId: sewing, expectedOn: null },
    { kind: "dependency", subjectId: upholstery, expectedOn: null },
  ]);
  await finish(cutting!);
  await finish(sewing!);
  await finish(upholstery!);
  expect((await readTaskBlockers(database, [delivery!])).get(delivery!)).toEqual([]);
  expect(first).toBeTruthy();
});

test("an approval neither approved nor withdrawn blocks", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const itemId = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  const [cutting] = await createItemTasks(database, itemId);
  const approval = () =>
    database.transaction().execute(async (transaction) => {
      const { rows } = await sql<{
        id: string;
      }>`insert into approval (job_id, title) values (${jobId}, 'Fabric') returning id`.execute(transaction);
      const id = rows[0]!.id;
      await sql`insert into approval_material (approval_id) values (${id})`.execute(transaction);
      await sql`insert into approval_blocks_task (approval_id, task_id) values (${id}, ${cutting})`.execute(
        transaction,
      );
      return id;
    });
  const open = await approval();
  const approved = await approval();
  await runSql(
    database,
    sql`insert into approval_sent (approval_id) values (${approved})`,
    sql`insert into approval_approved (approval_id, ip_address, user_agent) values (${approved}, '127.0.0.1', 'Test')`,
  );
  const withdrawn = await approval();
  await sql`insert into approval_withdrawn (approval_id) values (${withdrawn})`.execute(database);
  expect((await readTaskBlockers(database, [cutting!])).get(cutting!)).toEqual([
    { kind: "approval", subjectId: open, expectedOn: null },
  ]);
});

test("no task, no question; a task that isn't there isn't in the answer", async () => {
  expect(await readTaskBlockers(memory.database, [])).toEqual(new Map());
  expect(await readTaskBlockers(memory.database, ["01900000-0000-7000-8000-000000000000"])).toEqual(new Map());
});

test("an item task the task after the items also depends on by hand is one blocker", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  const [cutting, sewing, upholstery, delivery] = await createJobTasks(database, jobId);
  await runSql(database, sql`insert into task_dependency (task_id, required_task_id) values (${delivery}, ${sewing})`);
  expect((await readTaskBlockers(database, [delivery!])).get(delivery!)!.map((blocker) => blocker.subjectId)).toEqual([
    sewing,
    cutting,
    upholstery,
  ]);
});
