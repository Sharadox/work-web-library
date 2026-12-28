import { createOperationContext } from "@sharadox/work-web-library/operation-context";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createTimeFixture } from "@sharadox/work-web-library/time-entry/test-fixture";
import { createTimeOperations } from "@sharadox/work-web-library/time-operation";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";
import type { WorkOperation } from "@sharadox/work-web-library/work-operation/type";

let memory: TestWorkDatabase;
let fixture: ReturnType<typeof createTimeFixture>;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  fixture = createTimeFixture(memory);
});
afterAll(() => memory.close());

let clock = new Date("2027-01-04T09:00:00Z");
const operations = createTimeOperations({ ...EXAMPLE_WORK_OPTIONS, now: () => clock });

/** Calls an operation as an API would: the JSON body parsed by its input, the answer checked by its output. */
async function call(name: keyof typeof operations, body: unknown, context = createOperationContext()) {
  const operation = operations[name] as unknown as WorkOperation;
  const answer = await operation.run(memory.database, operation.input.parse(JSON.parse(JSON.stringify(body))), context);
  return operation.output.parse(answer);
}

test("declares every operation once, named after its key, with its way and words", () => {
  expect(Object.fromEntries(Object.entries(operations).map(([key, { way }]) => [key, way]))).toEqual({
    "time-entry-start": "create",
    "time-entry-stop": "write",
    "time-entry-create": "create",
    "time-entry-update": "write",
    "time-entry-delete": "delete",
    "time-entry-list": "read",
    "time-entry-running-read": "read",
    "staff-list": "read",
    "staff-read": "read",
    "staff-create": "write",
    "staff-update": "write",
    "staff-link": "write",
    "staff-unlink": "write",
    "staff-hourly-cost-set": "write",
    "report-time-read": "read",
    "job-labor-read": "read",
  });
  for (const [key, operation] of Object.entries(operations)) {
    expect(operation.name).toBe(key);
    expect(operation.description.length).toBeGreaterThan(10);
  }
});

test("runs every operation as an agent would", async () => {
  const { jobId, taskId } = await fixture.task();
  const accountId = await memory.createAccount();
  const { staffMemberId } = (await call("staff-create", { name: "Rosa" })) as { staffMemberId: string };
  expect(await call("staff-update", { staffMemberId, name: "Rosa Silva" })).toBeNull();
  expect(await call("staff-link", { staffMemberId, accountId })).toBeNull();
  expect(await call("staff-hourly-cost-set", { staffMemberId, amount: 1200, effectiveFrom: "2027-01-01" })).toBeNull();
  expect(await call("staff-read", { staffMemberId })).toMatchObject({
    name: "Rosa Silva",
    accountId,
    hourlyCosts: [{ amount: { amount: 1200, currency: "EUR" }, effectiveFrom: "2027-01-01" }],
  });
  expect(await call("staff-unlink", { staffMemberId })).toBeNull();
  expect(await call("staff-list", {})).toMatchObject({ items: [{ id: staffMemberId, accountId: null }] });
  await expect(call("staff-read", { staffMemberId: "01900000-0000-7000-8000-000000000000" })).rejects.toThrow(
    "staff-member-missing",
  );

  const { timeEntryId } = (await call("time-entry-start", { taskId, staffMemberId })) as { timeEntryId: string };
  clock = new Date("2027-01-04T10:00:00Z");
  expect(await call("time-entry-stop", { staffMemberId })).toMatchObject({ id: timeEntryId, minutes: 60 });
  expect(await call("time-entry-update", { timeEntryId, endedAt: "2027-01-04T09:30:00Z" })).toBeNull();
  const { timeEntryId: manual } = (await call("time-entry-create", {
    taskId,
    staffMemberId,
    startedAt: "2027-01-03T10:00:00Z",
    minutes: 30,
  })) as { timeEntryId: string };
  expect(
    await call("time-entry-update", { timeEntryId: manual, startedAt: "2027-01-03T11:00:00Z", minutes: 60 }),
  ).toBeNull();
  expect(await call("time-entry-list", { staffMemberId, from: "2027-01-03", to: "2027-01-04" })).toMatchObject({
    items: [
      { id: timeEntryId, minutes: 30 },
      { id: manual, minutes: 60 },
    ],
  });
  expect(await call("job-labor-read", { jobId })).toMatchObject({ minutes: 90, cost: { amount: 1800 } });
  expect(await call("report-time-read", { from: "2027-01-01", to: "2027-01-31" })).toMatchObject({
    minutes: 90,
    laborMinutes: 90,
    laborCost: { amount: 1800 },
  });
  expect(await call("time-entry-delete", { timeEntryId: manual })).toBeNull();
  expect(await call("time-entry-list", { taskId })).toMatchObject({ items: [{ id: timeEntryId }] });
});

test("refuses input that isn't shaped right before anything runs", () => {
  expect(operations["time-entry-create"].input.safeParse({ minutes: 1 }).success).toBe(false);
  expect(operations["time-entry-list"].input.safeParse({}).success).toBe(false);
  expect(operations["report-time-read"].input.safeParse({ from: "2027-1-1", to: "2027-01-31" }).success).toBe(false);
  expect(operations["staff-hourly-cost-set"].input.safeParse({ staffMemberId: "1", amount: 1 }).success).toBe(false);
});

test("the timer bar reads the caller's running entry, from the trusted context", async () => {
  const { taskId } = await fixture.task();
  const accountId = await memory.createAccount();
  const caller = createOperationContext({ accountId });
  const { staffMemberId } = (await call("staff-create", { name: "Rui", accountId })) as { staffMemberId: string };
  expect(await call("time-entry-running-read", {}, caller)).toBeNull();
  const { timeEntryId } = (await call("time-entry-start", { taskId, staffMemberId })) as { timeEntryId: string };
  expect(await call("time-entry-running-read", { accountId: await memory.createAccount() }, caller)).toMatchObject({
    id: timeEntryId,
    taskId,
    running: true,
  });
  expect(
    await call("time-entry-running-read", {}, createOperationContext({ accountId: await memory.createAccount() })),
  ).toBeNull();
  await expect(call("time-entry-running-read", {})).rejects.toThrow("caller-missing");
  await call("time-entry-stop", { staffMemberId });
  expect(await call("time-entry-running-read", {}, caller)).toBeNull();
});
