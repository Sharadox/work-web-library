import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApproval } from "@sharadox/work-web-library/approval-create";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { sendApproval } from "@sharadox/work-web-library/approval-send";
import { updateApproval } from "@sharadox/work-web-library/approval-update";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("changes a draft's title, description, items and blocked tasks, keeping what is left out", async () => {
  const job = await createTestApprovalJob(memory.database);
  const approvalId = await createApproval(memory.database, {
    jobId: job.jobId,
    title: "Fabric",
    kind: "material",
    itemIds: [job.itemIds[0]],
  });
  await updateApproval(memory.database, {
    approvalId,
    title: "Fabric and Piping",
    description: "Two swatches",
    blockedTaskIds: [job.taskIds[1]],
  });
  expect(await readApproval(memory.database, approvalId)).toMatchObject({
    title: "Fabric and Piping",
    description: "Two swatches",
    itemIds: [job.itemIds[0]],
    blockedTaskIds: [job.taskIds[1]],
  });
  await updateApproval(memory.database, { approvalId, description: "One swatch" });
  await updateApproval(memory.database, { approvalId, itemIds: [], blockedTaskIds: [] });
  await updateApproval(memory.database, { approvalId, itemIds: [job.itemIds[1]] });
  expect(await readApproval(memory.database, approvalId)).toMatchObject({
    title: "Fabric and Piping",
    description: "One swatch",
    itemIds: [job.itemIds[1]],
    blockedTaskIds: [],
  });
  await updateApproval(memory.database, { approvalId, description: null });
  expect(await readApproval(memory.database, approvalId)).toMatchObject({ description: null });
});

test("refuses a missing approval, a sent one, and wrong values", async () => {
  const job = await createTestApprovalJob(memory.database);
  const other = await createTestApprovalJob(memory.database);
  const approvalId = await createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material" });
  await expect(updateApproval(memory.database, { approvalId: randomUUID(), title: "X" })).rejects.toThrow(
    "approval-missing",
  );
  await expect(updateApproval(memory.database, { approvalId, title: "" })).rejects.toThrow("approval-title-invalid");
  await expect(updateApproval(memory.database, { approvalId, description: " " })).rejects.toThrow(
    "approval-description-invalid",
  );
  await expect(updateApproval(memory.database, { approvalId, itemIds: [other.itemIds[0]] })).rejects.toThrow(
    "item-not-in-job",
  );
  await sendApproval(memory.database, approvalId);
  await expect(updateApproval(memory.database, { approvalId, title: "Later" })).rejects.toThrow("approval-not-draft");
});
