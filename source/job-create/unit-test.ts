import { afterAll, beforeAll, expect, test } from "vitest";
import { createJob } from "@sharadox/work-web-library/job-create";
import { setJobDeadline } from "@sharadox/work-web-library/job-deadline-set";
import { setJobFinishEstimate } from "@sharadox/work-web-library/job-finish-estimate-set";
import { addJobNote } from "@sharadox/work-web-library/job-note-add";
import { deleteJobNote } from "@sharadox/work-web-library/job-note-delete";
import { setJobPriority } from "@sharadox/work-web-library/job-priority-set";
import { readJob } from "@sharadox/work-web-library/job-read";
import { setJobStart } from "@sharadox/work-web-library/job-start-set";
import { updateJob } from "@sharadox/work-web-library/job-update";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };
const clientPartyId = crypto.randomUUID();
const create = (input: Partial<Parameters<typeof createJob>[1]> = {}) =>
  createJob(memory.database, { clientPartyId, title: "Curtains", ...input }, options);

test("creates a job numbered in the year, with what is given, and reads it", async () => {
  const addressId = crypto.randomUUID();
  const { jobId, number } = await create({
    title: "  Living Room Curtains ",
    addressId,
    note: "Ring twice.",
    priority: 5,
    startOn: "2027-02-01",
    deadlineOn: "2027-03-01",
  });
  expect(number).toBe("J-2027-0001");
  const job = await readJob(memory.database, jobId, options);
  expect(job).toEqual({
    id: jobId,
    number,
    title: "Living Room Curtains",
    clientPartyId,
    state: "draft",
    priority: 5,
    startOn: "2027-02-01",
    deadlineOn: "2027-03-01",
    finishEstimateOn: null,
    createdAt: expect.any(Date),
    addressId,
    canceledReason: null,
    notes: [{ id: expect.any(String), text: "Ring twice.", createdAt: expect.any(Date), createdBy: null }],
    discounts: [],
    counts: { items: 0, tasks: 0, openTasks: 0, quotations: 0 },
  });
  const plain = await create();
  expect(plain.number).toBe("J-2027-0002");
  expect(await readJob(memory.database, plain.jobId, options)).toMatchObject({
    addressId: null,
    priority: null,
    startOn: null,
    deadlineOn: null,
    notes: [],
  });
  expect(await readJob(memory.database, crypto.randomUUID(), options)).toBeNull();
});

test("refuses a wrong title, note, priority or date, numbering nothing", async () => {
  await expect(create({ title: " " })).rejects.toMatchObject({ reason: "title-invalid" });
  await expect(create({ note: "" })).rejects.toMatchObject({ reason: "note-invalid" });
  await expect(create({ priority: 0.5 })).rejects.toMatchObject({ reason: "priority-invalid" });
  await expect(create({ startOn: "2027-02-30" })).rejects.toMatchObject({ reason: "date-invalid" });
  await expect(create({ deadlineOn: "soon" })).rejects.toMatchObject({ reason: "date-invalid" });
});

test("changes the title and address, its notes, priority and dates, and removes them with null", async () => {
  const { jobId } = await create();
  const addressId = crypto.randomUUID();
  await updateJob(memory.database, { jobId, title: "Bedroom", addressId });
  await updateJob(memory.database, { jobId });
  await setJobPriority(memory.database, { jobId, priority: -3 });
  await setJobStart(memory.database, { jobId, startOn: "2027-01-10" });
  await setJobDeadline(memory.database, { jobId, deadlineOn: "2027-01-20" });
  await setJobFinishEstimate(memory.database, { jobId, finishOn: "2027-01-18" });
  await setJobStart(memory.database, { jobId, startOn: "2027-01-11" });
  const noteId = await addJobNote(memory.database, { jobId, text: " Measure again. " });
  expect(await readJob(memory.database, jobId, options)).toMatchObject({
    title: "Bedroom",
    addressId,
    priority: -3,
    startOn: "2027-01-11",
    deadlineOn: "2027-01-20",
    finishEstimateOn: "2027-01-18",
    notes: [{ id: noteId, text: "Measure again." }],
  });
  await updateJob(memory.database, { jobId, addressId: null });
  await setJobPriority(memory.database, { jobId, priority: null });
  await setJobStart(memory.database, { jobId, startOn: null });
  await setJobDeadline(memory.database, { jobId, deadlineOn: null });
  await setJobFinishEstimate(memory.database, { jobId, finishOn: null });
  await deleteJobNote(memory.database, { jobId, noteId });
  expect(await readJob(memory.database, jobId, options)).toMatchObject({
    addressId: null,
    priority: null,
    startOn: null,
    deadlineOn: null,
    finishEstimateOn: null,
    notes: [],
  });
});

test("refuses changes that can't be made", async () => {
  const { jobId } = await create();
  const missing = crypto.randomUUID();
  await expect(updateJob(memory.database, { jobId, title: "" })).rejects.toMatchObject({ reason: "title-invalid" });
  await expect(updateJob(memory.database, { jobId: missing, title: "A" })).rejects.toMatchObject({
    reason: "job-missing",
  });
  await expect(setJobPriority(memory.database, { jobId, priority: 1e12 })).rejects.toMatchObject({
    reason: "priority-invalid",
  });
  await expect(setJobStart(memory.database, { jobId, startOn: "x" })).rejects.toMatchObject({ reason: "date-invalid" });
  await expect(setJobDeadline(memory.database, { jobId, deadlineOn: "x" })).rejects.toMatchObject({
    reason: "date-invalid",
  });
  await expect(setJobFinishEstimate(memory.database, { jobId, finishOn: "x" })).rejects.toMatchObject({
    reason: "date-invalid",
  });
  await expect(addJobNote(memory.database, { jobId, text: "" })).rejects.toMatchObject({ reason: "note-invalid" });
  await expect(addJobNote(memory.database, { jobId: missing, text: "A" })).rejects.toMatchObject({
    reason: "job-missing",
  });
  await expect(deleteJobNote(memory.database, { jobId, noteId: missing })).rejects.toMatchObject({
    reason: "note-missing",
  });
  await memory.database.insertInto("job_closed").values({ job_id: jobId }).execute();
  await expect(setJobPriority(memory.database, { jobId, priority: 1 })).rejects.toMatchObject({ reason: "job-closed" });
  expect(await addJobNote(memory.database, { jobId, text: "Closed, but noted." })).toEqual(expect.any(String));
});
