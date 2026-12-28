import { afterAll, beforeAll, expect, test } from "vitest";
import { sql } from "kysely";
import { cancelJob } from "@sharadox/work-web-library/job-cancel";
import { closeJob } from "@sharadox/work-web-library/job-close";
import { createJob } from "@sharadox/work-web-library/job-create";
import { deleteJob } from "@sharadox/work-web-library/job-delete";
import { deliverJob } from "@sharadox/work-web-library/job-deliver";
import { readJob } from "@sharadox/work-web-library/job-read";
import { createItem } from "@sharadox/work-web-library/item-create";
import { addTestApproval, addTestQuotation, addTestTask } from "@sharadox/work-web-library/test-job-fixture";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
let taskTypeId: string;
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  ({ id: taskTypeId } = await memory.database
    .insertInto("task_type")
    .values({ identifier: "install" })
    .returning("id")
    .executeTakeFirstOrThrow());
  const { id: taxRateId } = await memory.database
    .insertInto("tax_rate")
    .values({ identifier: "standard-23", basis_points: 2300 })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database.transaction().execute(async (transaction) => {
    const { id } = await transaction
      .insertInto("item_type")
      .values({ identifier: "curtain", tax_rate_id: taxRateId })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto("item_type_unit_piece").values({ item_type_id: id }).execute();
    await transaction.insertInto("item_type_withdrawal_standard").values({ item_type_id: id }).execute();
  });
});
afterAll(() => memory.close());

const create = async () =>
  (await createJob(memory.database, { clientPartyId: crypto.randomUUID(), title: "Curtains" }, options)).jobId;
const read = async (jobId: string) => (await readJob(memory.database, jobId, options))!;

test("cancels a job with its open tasks, open approvals and open quotations, in one go", async () => {
  const jobId = await create();
  const { itemId } = await createItem(memory.database, {
    jobId,
    itemType: "curtain",
    description: "Left",
    quantity: 1,
  });
  await addTestQuotation(memory.database, jobId, ["sent", "declined"]);
  const sent = await addTestQuotation(memory.database, jobId, ["sent"]);
  const open = await addTestTask(memory.database, { itemId }, taskTypeId);
  const done = await addTestTask(memory.database, { jobId }, taskTypeId, ["started", "finished"]);
  const jobTask = await addTestTask(memory.database, { jobId }, taskTypeId, ["started"]);
  const draftApproval = await addTestApproval(memory.database, jobId);
  const sentApproval = await addTestApproval(memory.database, jobId, { sent: true });
  const approved = await addTestApproval(memory.database, jobId, { sent: true, approved: true });
  expect((await read(jobId)).counts).toEqual({ items: 1, tasks: 3, openTasks: 2, quotations: 2 });

  await cancelJob(memory.database, { jobId, reason: " The client moved. " });
  expect(await read(jobId)).toMatchObject({
    state: "canceled",
    canceledReason: "The client moved.",
    counts: { items: 1, tasks: 3, openTasks: 0, quotations: 2 },
  });
  const canceled = await memory.database.selectFrom("task_canceled").select("task_id").execute();
  expect(canceled.map(({ task_id }) => task_id).sort()).toEqual([open, jobTask].sort());
  expect(canceled.map(({ task_id }) => task_id)).not.toContain(done);
  const withdrawn = await memory.database.selectFrom("approval_withdrawn").select("approval_id").execute();
  expect(withdrawn.map(({ approval_id }) => approval_id).sort()).toEqual([draftApproval, sentApproval].sort());
  expect(withdrawn.map(({ approval_id }) => approval_id)).not.toContain(approved);
  const quotations = await memory.database.selectFrom("quotation_withdrawn").select("quotation_id").execute();
  expect(quotations.map(({ quotation_id }) => quotation_id)).toEqual([sent]);

  await expect(cancelJob(memory.database, { jobId, reason: "Again." })).rejects.toMatchObject({
    reason: "job-canceled",
  });
  await expect(deliverJob(memory.database, jobId)).rejects.toMatchObject({ reason: "job-canceled" });
});

test("refuses to cancel without a reason, or a delivered job", async () => {
  const jobId = await create();
  await expect(cancelJob(memory.database, { jobId, reason: " " })).rejects.toMatchObject({ reason: "reason-invalid" });
  await memory.database.insertInto("job_delivered").values({ job_id: jobId }).execute();
  await expect(cancelJob(memory.database, { jobId, reason: "Late." })).rejects.toMatchObject({
    reason: "job-delivered",
  });
});

test("delivers an accepted job by hand once its job tasks are done, then closes it", async () => {
  const jobId = await create();
  await expect(deliverJob(memory.database, jobId)).rejects.toMatchObject({ reason: "job-not-accepted" });
  await addTestQuotation(memory.database, jobId, ["sent", "accepted"]);
  const taskId = await addTestTask(memory.database, { jobId }, taskTypeId, ["started"]);
  await expect(deliverJob(memory.database, jobId)).rejects.toMatchObject({
    reason: "job-tasks-open",
    detail: { taskIds: [taskId] },
  });
  await expect(closeJob(memory.database, jobId)).rejects.toMatchObject({ reason: "job-not-delivered" });
  await memory.database.insertInto("task_finished").values({ task_id: taskId }).execute();
  await deliverJob(memory.database, jobId);
  expect((await read(jobId)).state).toBe("delivered");
  await expect(deliverJob(memory.database, jobId)).rejects.toMatchObject({ reason: "job-delivered" });
  await closeJob(memory.database, jobId);
  expect((await read(jobId)).state).toBe("closed");
  await expect(closeJob(memory.database, jobId)).rejects.toMatchObject({ reason: "job-closed" });
  await expect(closeJob(memory.database, crypto.randomUUID())).rejects.toMatchObject({ reason: "job-missing" });
});

test("deletes a job never quoted, draft quotations and all, and refuses one quoted or still named elsewhere", async () => {
  const jobId = await create();
  const { itemId } = await createItem(memory.database, {
    jobId,
    itemType: "curtain",
    description: "Left",
    quantity: 1,
  });
  const draft = await addTestQuotation(memory.database, jobId);
  await memory.database
    .insertInto("quotation_line")
    .values({
      quotation_id: draft,
      position: 0,
      item_id: itemId,
      description: "Left",
      quantity: 1,
      unit_amount: 0,
      gross_amount: 0,
      discount_amount: 0,
      job_discount_amount: 0,
      net_amount: 0,
      tax_rate_basis_points: 0,
      tax_amount: 0,
    })
    .execute();
  await deleteJob(memory.database, jobId);
  expect(await readJob(memory.database, jobId, options)).toBeNull();
  await expect(deleteJob(memory.database, jobId)).rejects.toMatchObject({ reason: "job-missing" });

  const quoted = await create();
  await addTestQuotation(memory.database, quoted, ["sent", "withdrawn"]);
  await expect(deleteJob(memory.database, quoted)).rejects.toMatchObject({ reason: "job-quoted" });

  const named = await create();
  await sql`create table public.payment_request (id uuid primary key default uuidv7(),
    job_id uuid not null references platform.job (id) on delete restrict)`.execute(memory.database);
  await sql`insert into public.payment_request (job_id) values (${named})`.execute(memory.database);
  await expect(deleteJob(memory.database, named)).rejects.toMatchObject({ reason: "job-in-use" });
});
