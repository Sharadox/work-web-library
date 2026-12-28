import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { approveApproval } from "@sharadox/work-web-library/approval-approve";
import { createApproval } from "@sharadox/work-web-library/approval-create";
import { readApproval } from "@sharadox/work-web-library/approval-read";
import { sendApproval } from "@sharadox/work-web-library/approval-send";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const person = { name: " Ana Silva ", identifier: "ana", email: "ana@example.com" };

test("approves a sent approval and keeps the proof, which outlives the Account", async () => {
  const job = await createTestApprovalJob(memory.database);
  const accountId = await memory.createAccount();
  const approvalId = await createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material" });
  await sendApproval(memory.database, approvalId);
  await approveApproval(
    memory.database,
    {
      approvalId,
      accountId,
      person,
      ipAddress: "192.0.2.1",
      userAgent: "x".repeat(1500),
    },
    EXAMPLE_WORK_OPTIONS,
  );
  const approval = await readApproval(memory.database, approvalId);
  expect(approval).toMatchObject({
    state: "approved",
    approved: {
      name: "Ana Silva",
      identifier: "ana",
      email: "ana@example.com",
      accountId,
      ipAddress: "192.0.2.1",
      userAgent: "x".repeat(1000),
    },
  });
  expect(approval?.approvedAt).toEqual(approval?.approved?.approvedAt);
  await memory.deleteAccount(accountId);
  expect((await readApproval(memory.database, approvalId))?.approved).toMatchObject({
    name: "Ana Silva",
    accountId: null,
  });
});

test("refuses a draft, an answered one, a missing one and an empty proof", async () => {
  const job = await createTestApprovalJob(memory.database);
  const accountId = await memory.createAccount();
  const approvalId = await createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material" });
  const input = { approvalId, accountId, person, ipAddress: "192.0.2.1", userAgent: "Test" };
  await expect(approveApproval(memory.database, input, EXAMPLE_WORK_OPTIONS)).rejects.toThrow("approval-not-sent");
  await expect(
    approveApproval(memory.database, { ...input, approvalId: randomUUID() }, EXAMPLE_WORK_OPTIONS),
  ).rejects.toThrow("approval-missing");
  await sendApproval(memory.database, approvalId);
  await expect(
    approveApproval(memory.database, { ...input, person: { ...person, name: " " } }, EXAMPLE_WORK_OPTIONS),
  ).rejects.toThrow("approval-person-invalid");
  await expect(approveApproval(memory.database, { ...input, ipAddress: "" }, EXAMPLE_WORK_OPTIONS)).rejects.toThrow(
    "approval-proof-invalid",
  );
  await expect(approveApproval(memory.database, { ...input, userAgent: " " }, EXAMPLE_WORK_OPTIONS)).rejects.toThrow(
    "approval-proof-invalid",
  );
  await approveApproval(memory.database, input, EXAMPLE_WORK_OPTIONS);
  await expect(approveApproval(memory.database, input, EXAMPLE_WORK_OPTIONS)).rejects.toThrow("approval-not-sent");
});
