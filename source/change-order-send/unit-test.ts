import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { createChangeOrder } from "@sharadox/work-web-library/change-order-create";
import { sendChangeOrder } from "@sharadox/work-web-library/change-order-send";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("sends a change order's approval", async () => {
  const job = await createTestApprovalJob(memory.database);
  const { changeOrderId, approvalId } = await createChangeOrder(memory.database, {
    jobId: job.jobId,
    removeItemIds: [job.itemIds[1]],
  });
  await sendChangeOrder(memory.database, changeOrderId);
  expect((await readApproval(memory.database, approvalId))?.state).toBe("sent");
  await expect(sendChangeOrder(memory.database, changeOrderId)).rejects.toThrow("approval-not-draft");
  await expect(sendChangeOrder(memory.database, randomUUID())).rejects.toThrow("change-order-missing");
});
