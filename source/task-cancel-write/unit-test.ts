import { afterAll, beforeAll, expect, test } from "vitest";
import { writeTaskCancel } from "@sharadox/work-web-library/task-cancel-write";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("cancels the open tasks given, deleting their holds, and leaves the closed ones as they are", async () => {
  const job = await createTestApprovalJob(memory.database);
  const [held, finished] = job.taskIds;
  await memory.database.insertInto("task_hold").values({ task_id: held, reason_text: "Fabric" }).execute();
  await memory.database.insertInto("task_started").values({ task_id: finished }).execute();
  await memory.database.insertInto("task_finished").values({ task_id: finished }).execute();
  await writeTaskCancel(memory.database, []);
  await writeTaskCancel(memory.database, [held, finished]);
  const rows = (table: "task_hold" | "task_canceled") =>
    memory.database.selectFrom(table).select("task_id").where("task_id", "in", job.taskIds).execute();
  expect(await rows("task_hold")).toEqual([]);
  expect(await rows("task_canceled")).toEqual([{ task_id: held }]);
});
