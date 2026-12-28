import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApproval } from "@sharadox/work-web-library/approval-create";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { sendApproval } from "@sharadox/work-web-library/approval-send";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("sends a draft once", async () => {
  const job = await createTestApprovalJob(memory.database);
  const approvalId = await createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material" });
  await sendApproval(memory.database, approvalId);
  const approval = await readApproval(memory.database, approvalId);
  expect(approval?.state).toBe("sent");
  expect(approval?.sentAt).toBeInstanceOf(Date);
  await expect(sendApproval(memory.database, approvalId)).rejects.toThrow("approval-not-draft");
  await expect(sendApproval(memory.database, randomUUID())).rejects.toThrow("approval-missing");
});
