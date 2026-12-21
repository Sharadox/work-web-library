import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createItemTasks } from "@sharadox/work-web-library/item-task-create";
import { readTaskStates } from "@sharadox/work-web-library/task-state-read";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestItem,
  createTestJob,
  runSql,
  seedTaskConfiguration,
  TEST_FEED_OPTIONS,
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

test("reads each task's state, blockers and available date", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const itemId = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  const [cutting, sewing, upholstery] = await createItemTasks(database, itemId);
  let states = await readTaskStates(database, [cutting!, sewing!, upholstery!], TEST_FEED_OPTIONS);
  expect(states.get(cutting!)).toEqual({ state: "ready", blockers: [], availableOn: null });
  expect(states.get(sewing!)!.state).toBe("blocked");

  await runSql(
    database,
    sql`insert into job_start (job_id, starts_on) values (${jobId}, '2027-01-06')`,
    sql`insert into task_start (task_id, starts_on) values (${cutting}, '2027-01-05')`,
  );
  states = await readTaskStates(database, [cutting!], TEST_FEED_OPTIONS);
  expect(states.get(cutting!)).toEqual({ state: "scheduled", blockers: [], availableOn: "2027-01-06" });

  await sql`insert into task_hold (task_id, reason_text) values (${cutting}, 'Waiting')`.execute(database);
  expect((await readTaskStates(database, [cutting!], TEST_FEED_OPTIONS)).get(cutting!)!.state).toBe("on-hold");
  await runSql(
    database,
    sql`delete from task_hold where task_id = ${cutting}`,
    sql`insert into task_started (task_id) values (${cutting})`,
  );
  expect((await readTaskStates(database, [cutting!], TEST_FEED_OPTIONS)).get(cutting!)!.state).toBe("started");
  await runSql(
    database,
    sql`insert into task_finished (task_id) values (${cutting})`,
    sql`insert into task_canceled (task_id) values (${upholstery})`,
  );
  states = await readTaskStates(database, [cutting!, upholstery!], TEST_FEED_OPTIONS);
  expect(states.get(cutting!)!.state).toBe("finished");
  expect(states.get(upholstery!)!.state).toBe("canceled");
});

test("merges the blockers and dates other libraries give", async () => {
  const { database } = memory;
  const jobId = await createTestJob(database);
  const itemId = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  const [cutting, sewing] = await createItemTasks(database, itemId);
  const states = await readTaskStates(database, [cutting!, sewing!], {
    ...TEST_FEED_OPTIONS,
    readOutsideBlockers: async (_database, taskIds) =>
      new Map([[taskIds[1]!, [{ kind: "material", subjectId: null, expectedOn: "2027-01-08" }]]]),
    readOutsideDates: async (_database, taskIds) => new Map([[taskIds[0]!, "2027-01-20"]]),
  });
  expect(states.get(cutting!)).toEqual({ state: "scheduled", blockers: [], availableOn: "2027-01-20" });
  expect(states.get(sewing!)!.blockers.map((blocker) => blocker.kind)).toEqual(["dependency", "material"]);
});

test("a task that isn't there isn't in the answer", async () => {
  expect(await readTaskStates(memory.database, ["01900000-0000-7000-8000-000000000000"], TEST_FEED_OPTIONS)).toEqual(
    new Map(),
  );
  expect(await readTaskStates(memory.database, [], TEST_FEED_OPTIONS)).toEqual(new Map());
});
