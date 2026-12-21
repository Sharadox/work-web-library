import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApproval } from "@sharadox/work-web-library/approval-create";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { rejectApproval } from "@sharadox/work-web-library/approval-reject";
import { sendApproval } from "@sharadox/work-web-library/approval-send";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("rejects a sent approval with the client's comment", async () => {
  const job = await createTestApprovalJob(memory.database);
  const approvalId = await createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material" });
  await expect(rejectApproval(memory.database, { approvalId, comment: "Too dark" })).rejects.toThrow(
    "approval-not-sent",
  );
  await sendApproval(memory.database, approvalId);
  await expect(rejectApproval(memory.database, { approvalId, comment: " " })).rejects.toThrow(
    "approval-comment-invalid",
  );
  await expect(rejectApproval(memory.database, { approvalId: randomUUID(), comment: "No" })).rejects.toThrow(
    "approval-missing",
  );
  await rejectApproval(memory.database, { approvalId, comment: " Too dark " });
  const approval = await readApproval(memory.database, approvalId);
  expect(approval).toMatchObject({ state: "rejected", rejected: { comment: "Too dark" } });
  expect(approval?.rejectedAt).toEqual(approval?.rejected?.rejectedAt);
  await expect(rejectApproval(memory.database, { approvalId, comment: "Again" })).rejects.toThrow("approval-not-sent");
});
