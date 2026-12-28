import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApproval } from "@sharadox/work-web-library/approval-create";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { sendApproval } from "@sharadox/work-web-library/approval-send";
import { withdrawApproval } from "@sharadox/work-web-library/approval-withdraw";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("withdraws a draft or a sent approval, once", async () => {
  const job = await createTestApprovalJob(memory.database);
  const draft = await createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material" });
  const sent = await createApproval(memory.database, { jobId: job.jobId, title: "Sample", kind: "sample" });
  await sendApproval(memory.database, sent);
  await withdrawApproval(memory.database, draft);
  await withdrawApproval(memory.database, sent);
  for (const approvalId of [draft, sent]) {
    const approval = await readApproval(memory.database, approvalId);
    expect(approval?.state).toBe("withdrawn");
    expect(approval?.withdrawnAt).toBeInstanceOf(Date);
  }
  await expect(withdrawApproval(memory.database, draft)).rejects.toThrow("approval-not-open");
  await expect(withdrawApproval(memory.database, randomUUID())).rejects.toThrow("approval-missing");
});
