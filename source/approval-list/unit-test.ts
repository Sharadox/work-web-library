import { afterAll, beforeAll, expect, test } from "vitest";
import { createApproval } from "@sharadox/work-web-library/approval-create";
import { listApprovals } from "@sharadox/work-web-library/approval-list";
import { sendApproval } from "@sharadox/work-web-library/approval-send";
import { createTestApprovalJob } from "@sharadox/work-web-library/test-approval-data";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("lists a job's approvals, oldest first, optionally in one state", async () => {
  const job = await createTestApprovalJob(memory.database);
  const other = await createTestApprovalJob(memory.database);
  const first = await createApproval(memory.database, { jobId: job.jobId, title: "Fabric", kind: "material" });
  const second = await createApproval(memory.database, { jobId: job.jobId, title: "Design", kind: "design" });
  await createApproval(memory.database, { jobId: other.jobId, title: "Other", kind: "sample" });
  await sendApproval(memory.database, second);
  const all = await listApprovals(memory.database, { jobId: job.jobId });
  expect(all.map(({ id, title, kind, state }) => ({ id, title, kind, state }))).toEqual([
    { id: first, title: "Fabric", kind: "material", state: "draft" },
    { id: second, title: "Design", kind: "design", state: "sent" },
  ]);
  expect(all[0]).toMatchObject({ jobId: job.jobId, changeOrderId: null });
  expect((await listApprovals(memory.database, { jobId: job.jobId, state: "sent" })).map(({ id }) => id)).toEqual([
    second,
  ]);
});
