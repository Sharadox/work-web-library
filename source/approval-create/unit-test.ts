import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApproval } from "@sharadox/work-web-library/approval-create";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("creates a draft approval with its kind, description, items and blocked tasks", async () => {
  const job = await createTestApprovalJob(memory.database);
  const approvalId = await createApproval(memory.database, {
    jobId: job.jobId,
    title: "  Fabric for the Sofa ",
    description: " Linen, natural ",
    kind: "material",
    itemIds: [job.itemIds[0], job.itemIds[0]],
    blockedTaskIds: [job.taskIds[0]],
  });
  const approval = await readApproval(memory.database, approvalId);
  expect(approval).toMatchObject({
    jobId: job.jobId,
    title: "Fabric for the Sofa",
    description: "Linen, natural",
    kind: "material",
    state: "draft",
    changeOrderId: null,
    itemIds: [job.itemIds[0]],
    blockedTaskIds: [job.taskIds[0]],
    sentAt: null,
    approved: null,
    rejected: null,
  });
});

test("creates every kind, without a description or links", async () => {
  const job = await createTestApprovalJob(memory.database);
  for (const kind of ["sample", "design", "change-order"] as const) {
    const approvalId = await createApproval(memory.database, { jobId: job.jobId, title: "Look", kind });
    expect(await readApproval(memory.database, approvalId)).toMatchObject({ kind, description: null, itemIds: [] });
  }
});

test("refuses a missing job, wrong texts, and items or tasks of another job", async () => {
  const job = await createTestApprovalJob(memory.database);
  const other = await createTestApprovalJob(memory.database);
  const base = { jobId: job.jobId, title: "Fabric", kind: "material" as const };
  await expect(createApproval(memory.database, { ...base, jobId: randomUUID() })).rejects.toThrow("job-missing");
  await expect(createApproval(memory.database, { ...base, title: " " })).rejects.toThrow("approval-title-invalid");
  await expect(createApproval(memory.database, { ...base, description: "" })).rejects.toThrow(
    "approval-description-invalid",
  );
  await expect(createApproval(memory.database, { ...base, itemIds: [other.itemIds[0]] })).rejects.toThrow(
    "item-not-in-job",
  );
  await expect(createApproval(memory.database, { ...base, itemIds: [randomUUID()] })).rejects.toThrow(
    "item-not-in-job",
  );
  await expect(createApproval(memory.database, { ...base, blockedTaskIds: [other.taskIds[0]] })).rejects.toThrow(
    "task-not-in-job",
  );
  const approvals = await memory.database.selectFrom("approval").select("id").where("job_id", "=", job.jobId).execute();
  expect(approvals).toEqual([]);
});

test("passes other database errors on", async () => {
  const job = await createTestApprovalJob(memory.database);
  await expect(
    createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material", itemIds: ["not-a-uuid"] }),
  ).rejects.toThrow(/uuid/);
  await expect(
    createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material", blockedTaskIds: ["x"] }),
  ).rejects.toThrow(/uuid/);
});
