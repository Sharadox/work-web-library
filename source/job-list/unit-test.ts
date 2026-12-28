import { afterAll, beforeAll, expect, test } from "vitest";
import { createJob } from "@sharadox/work-web-library/job-create";
import { listJobs } from "@sharadox/work-web-library/job-list";
import { readJob } from "@sharadox/work-web-library/job-read";
import { JOB_STATES } from "@sharadox/work-web-library/job-state";
import { addTestQuotation, addTestTask } from "@sharadox/work-web-library/test-job-fixture";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
const ids: Record<string, string> = {};
const ana = crypto.randomUUID();
const bruno = crypto.randomUUID();
const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };

beforeAll(async () => {
  memory = await createTestWorkDatabase();
  const database = memory.database;
  const { id: taskTypeId } = await database
    .insertInto("task_type")
    .values({ identifier: "install" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const make = async (state: string, clientPartyId = ana, startOn?: string) => {
    const { jobId } = await createJob(database, { clientPartyId, title: `Job ${state} 100%`, startOn }, options);
    ids[state] = jobId;
    return jobId;
  };
  await make("draft", bruno);
  await addTestQuotation(database, await make("quoted"), ["sent"]);
  await addTestQuotation(database, await make("accepted"), ["sent", "accepted"]);
  await addTestQuotation(database, await make("booked", ana, "2027-01-05"), ["sent", "accepted"]);
  const started = await make("in-progress", ana, "2027-01-04");
  await addTestQuotation(database, started, ["sent", "accepted"]);
  await addTestTask(database, { jobId: started }, taskTypeId, ["started"]);
  await addTestTask(database, { jobId: started }, taskTypeId, ["canceled"]);
  await database
    .insertInto("job_delivered")
    .values({ job_id: await make("delivered") })
    .execute();
  const closed = await make("closed");
  await database.insertInto("job_delivered").values({ job_id: closed }).execute();
  await database.insertInto("job_closed").values({ job_id: closed }).execute();
  await database
    .insertInto("job_canceled")
    .values({ job_id: await make("canceled"), reason_text: "Moved." })
    .execute();
  // Declined, withdrawn and expired quotations leave a job draft.
  const declined = await make("declined-draft");
  await addTestQuotation(database, declined, ["sent", "declined"]);
  await addTestQuotation(database, declined, ["sent", "withdrawn"]);
  await addTestQuotation(database, declined, ["sent", "expired"]);
});
afterAll(() => memory.close());

const titles = async (input: Parameters<typeof listJobs>[1]) =>
  (await listJobs(memory.database, input, options)).items.map(({ title }) => title);

test("lists jobs newest first, each in its state, the same as reading it", async () => {
  const page = await listJobs(memory.database, {}, options);
  expect(page.items).toHaveLength(Object.keys(ids).length);
  expect(page.items[0]!.title).toBe("Job declined-draft 100%");
  expect(page.nextCursor).toBeNull();
  for (const item of page.items) {
    expect(item.state).toBe((await readJob(memory.database, item.id, options))!.state);
  }
});

test("filters by state, in SQL the same as readJobState", async () => {
  for (const state of JOB_STATES) {
    const found = await titles({ state });
    expect(found).toEqual(state === "draft" ? ["Job declined-draft 100%", "Job draft 100%"] : [`Job ${state} 100%`]);
  }
});

test("filters by client and searches number and title, % and _ as themselves", async () => {
  expect(await titles({ clientPartyId: bruno })).toEqual(["Job draft 100%"]);
  expect(await titles({ search: "BOOKED" })).toEqual(["Job booked 100%"]);
  expect(await titles({ search: "J-2027-0001" })).toEqual(["Job draft 100%"]);
  expect(await titles({ search: "job draft" })).toEqual(["Job declined-draft 100%", "Job draft 100%"]);
  expect(await titles({ search: "100%" })).toHaveLength(Object.keys(ids).length);
  expect(await titles({ search: "1_0" })).toEqual([]);
  expect(await titles({ search: "  " })).toHaveLength(Object.keys(ids).length);
});

test("reads a page at a time", async () => {
  const first = await listJobs(memory.database, { limit: 6 }, options);
  const second = await listJobs(memory.database, { limit: 6, cursor: first.nextCursor }, options);
  expect([...first.items, ...second.items].map(({ id }) => id)).toEqual(
    (await listJobs(memory.database, {}, options)).items.map(({ id }) => id),
  );
  expect(second.nextCursor).toBeNull();
});
