import { createOperationContext } from "@sharadox/work-web-library/operation-context";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTaskOperations } from "@sharadox/work-web-library/task-operation";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestSofaJob,
  seedTaskConfiguration,
  TEST_FEED_OPTIONS,
  type TaskConfiguration,
} from "@sharadox/work-web-library/test-fixture/task";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
let configuration: TaskConfiguration;
let workerId: string;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  configuration = await seedTaskConfiguration(memory);
  workerId = await memory.createAccount();
});
afterAll(() => memory.close());

const operations = () =>
  createTaskOperations({
    ...TEST_FEED_OPTIONS,
    readWorkers: async () => [
      { accountId: workerId, roleIds: [configuration.sewerRoleId, configuration.fitterRoleId], absences: [] },
    ],
  });

/** Runs an operation as an API would: the input parsed, the output checked against its schema. */
const call = async (name: keyof ReturnType<typeof operations>, body: unknown, context = createOperationContext()) => {
  const operation = operations()[name];
  const output = await operation.run(memory.database, operation.input.parse(body) as never, context);
  return operation.output.parse(output) as never;
};

test("declares every task and feed operation once, named as served", () => {
  const declared = operations();
  expect(Object.keys(declared)).toEqual([
    "task-list",
    "task-read",
    "task-create",
    "task-update",
    "task-start",
    "task-finish",
    "task-hold",
    "task-resume",
    "task-reopen",
    "task-cancel",
    "task-assign",
    "task-unassign",
    "task-priority-set",
    "task-first-put",
    "task-start-set",
    "task-deadline-set",
    "task-dependency-add",
    "task-dependency-remove",
    "feed-read",
    "feed-estimate-read",
  ]);
  for (const [name, operation] of Object.entries(declared)) {
    expect(operation.name).toBe(name);
    expect(operation.description.length).toBeGreaterThan(10);
  }
  expect(declared["task-start"].way).toBe("write");
  expect(declared["task-create"].way).toBe("create");
  expect(declared["feed-read"].way).toBe("read");
});

test("runs a task's life through the operations", async () => {
  const { jobId, itemId, cuttingId, sewingId, upholsteryId } = await createTestSofaJob(memory.database, configuration);
  const roleIds = [configuration.sewerRoleId];
  expect((await call("task-list", { jobId })) as unknown[]).toHaveLength(3);
  expect((await call("task-list", { itemId })) as unknown[]).toHaveLength(3);
  expect(() => operations()["task-list"].input.parse({})).toThrow();
  const { taskId } = await call("task-create", { jobId, taskTypeId: configuration.measuringTypeId, note: "Hi." });
  const { taskId: itemTaskId } = await call("task-create", { itemId, taskTypeId: configuration.sewingTypeId });
  expect(await call("task-cancel", { taskId: itemTaskId })).toEqual({ jobDelivered: false });
  expect(await call("task-update", { taskId, note: "Second note." })).toMatchObject({ noteId: expect.any(String) });
  expect(await call("task-read", { taskId })).toMatchObject({
    jobId,
    notes: [{ text: "Hi." }, { text: "Second note." }],
  });
  await expect(call("task-read", { taskId: "01900000-0000-7000-8000-000000000000" })).rejects.toThrow("task-missing");
  expect(await call("task-cancel", { taskId })).toEqual({ jobDelivered: false });

  expect(await call("task-assign", { taskId: cuttingId, accountId: workerId })).toBeNull();
  expect(await call("task-unassign", { taskId: cuttingId, accountId: workerId })).toBeNull();
  expect(await call("task-priority-set", { taskId: cuttingId, value: 1 })).toBeNull();
  // The caller's Account and Roles come from the trusted context, never from the body.
  const caller = createOperationContext({ accountId: workerId, roleIds });
  await expect(call("task-first-put", { taskId: sewingId, accountId: workerId, roleIds })).rejects.toThrow(
    "caller-missing",
  );
  expect(await call("task-first-put", { taskId: sewingId }, caller)).toEqual({ value: 2 });
  expect(await call("task-start-set", { taskId: cuttingId, startsOn: null })).toBeNull();
  expect(await call("task-deadline-set", { taskId: upholsteryId, dueOn: "2027-02-01" })).toBeNull();
  expect(await call("task-dependency-add", { taskId: upholsteryId, requiredTaskId: cuttingId })).toBeNull();
  expect(await call("task-dependency-remove", { taskId: upholsteryId, requiredTaskId: cuttingId })).toBeNull();

  expect(await call("task-start", { taskId: cuttingId })).toBeNull();
  expect(await call("task-hold", { taskId: cuttingId, reason: "Lunch." })).toBeNull();
  expect(await call("task-resume", { taskId: cuttingId })).toBeNull();
  expect(await call("task-finish", { taskId: cuttingId })).toEqual({ jobDelivered: false });
  expect(await call("task-reopen", { taskId: cuttingId, reason: "Redo." })).toBeNull();
  expect(await call("task-finish", { taskId: cuttingId })).toEqual({ jobDelivered: false });

  await expect(call("feed-read", { accountId: workerId, roleIds })).rejects.toThrow("caller-missing");
  const feed = (await call("feed-read", { filter: { jobIds: [jobId] } }, caller)) as {
    now: { task: { id: string } }[];
  };
  expect(feed.now.map((each) => each.task.id)).toEqual([sewingId]);
  expect(((await call("feed-read", {}, caller)) as { now: unknown[] }).now.length).toBeGreaterThan(0);
  const estimate = (await call("feed-estimate-read", {})) as { jobs: { jobId: string }[]; tasks: unknown[] };
  expect(estimate.jobs.map((job) => job.jobId)).toContain(jobId);
  expect(estimate.tasks.length).toBeGreaterThan(0);
});

test("task-start and task-resume time the caller, from the trusted context", async () => {
  const { cuttingId } = await createTestSofaJob(memory.database, configuration);
  const accountId = await memory.createAccount();
  const { id: staffMemberId } = await memory.database
    .insertInto("staff_member")
    .values({ name: "Vera" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("staff_member_account")
    .values({ staff_member_id: staffMemberId, account_id: accountId })
    .execute();
  const caller = createOperationContext({ accountId });
  const running = () =>
    memory.database
      .selectFrom("time_entry_running")
      .select("time_entry_id")
      .where("staff_member_id", "=", staffMemberId)
      .execute();
  expect(await call("task-start", { taskId: cuttingId }, caller)).toBeNull();
  expect(await running()).toHaveLength(1);
  expect(await call("task-hold", { taskId: cuttingId, reason: "Lunch." }, caller)).toBeNull();
  expect(await running()).toHaveLength(0);
  expect(await call("task-resume", { taskId: cuttingId }, caller)).toBeNull();
  expect(await running()).toHaveLength(1);
});
