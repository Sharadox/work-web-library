import { afterAll, beforeAll, expect, test } from "vitest";
import { createApprovalOperations } from "@sharadox/work-web-library/approval-operation";
import { createJobOperations } from "@sharadox/work-web-library/job-operation";
import { createOperationContext } from "@sharadox/work-web-library/operation-context";
import { createQuotationOperations } from "@sharadox/work-web-library/quotation-operation";
import { createTaskOperations } from "@sharadox/work-web-library/task-operation";
import { TEST_FEED_OPTIONS } from "@sharadox/work-web-library/test-fixture/task";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { createTimeOperations } from "@sharadox/work-web-library/time-operation";
import { createWorkOperations } from "@sharadox/work-web-library/work-operation-create";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const options = { ...TEST_FEED_OPTIONS, readWorkers: async () => [] };

test("gathers every work operation once, each under its own name", () => {
  const operations = createWorkOperations(options);
  const parts = [
    createJobOperations(options),
    createQuotationOperations(options),
    createTaskOperations(options),
    createApprovalOperations(options),
    createTimeOperations(options),
  ];
  const names = parts.flatMap((part) => Object.keys(part));
  expect(new Set(names).size).toBe(names.length);
  expect(Object.keys(operations).sort()).toEqual([...names].sort());
  for (const [key, operation] of Object.entries(operations)) expect(operation.name).toBe(key);
  expect(operations["time-entry-running-read"].way).toBe("read");
});

test("runs an operation from the registry with the trusted context", async () => {
  const operations = createWorkOperations(options);
  const read = operations["time-entry-running-read"];
  const accountId = await memory.createAccount();
  expect(await read.run(memory.database, read.input.parse({}), createOperationContext({ accountId }))).toBeNull();
});
