// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { JobView } from "@sharadox/work-web-library/job-view";
import type { Item } from "@sharadox/work-web-library/item-select/type";
import type { Job } from "@sharadox/work-web-library/job-select/type";
import type { JobViewProperties } from "@sharadox/work-web-library/job-view/type";
import type { TaskSummary } from "@sharadox/work-web-library/task/type";

afterEach(cleanup);

const JOB: Job = {
  id: "job",
  number: "LPD-2027-0001",
  title: "Living Room",
  clientPartyId: "client",
  state: "in-progress",
  priority: null,
  startOn: "2027-01-04",
  deadlineOn: "2027-02-01",
  finishEstimateOn: null,
  createdAt: new Date("2027-01-01T00:00:00Z"),
  addressId: null,
  canceledReason: null,
  notes: [],
  discounts: [],
  counts: { items: 2, tasks: 4, openTasks: 3, quotations: 1 },
};
const item = (id: string, description: string, extra: Partial<Item> = {}): Item => ({
  id,
  jobId: "job",
  itemType: "sofa",
  position: 0,
  description,
  quantity: 2.5,
  unit: "meter",
  unitPrice: null,
  taxRate: null,
  priceManual: false,
  canceled: false,
  pendingChange: false,
  labelCode: null,
  discounts: [],
  ...extra,
});
const task = (id: string, itemId: string | null, state: TaskSummary["state"], extra: Partial<TaskSummary> = {}) =>
  ({
    id,
    jobId: "job",
    itemId,
    taskTypeId: `type-${id}`,
    position: 0,
    afterItems: false,
    state,
    blockers: [],
    availableOn: null,
    startOn: null,
    deadline: null,
    priority: null,
    assigneeIds: [],
    requiredTaskIds: [],
    createdAt: new Date(),
    ...extra,
  }) as TaskSummary;
const ITEMS = [item("fabric", "Curtain fabric"), item("rail", "Rail", { canceled: true, unit: "unit", quantity: 1 })];
const TASKS = [
  task("cutting", "fabric", "finished"),
  task("sewing", "fabric", "blocked", { requiredTaskIds: ["cutting", "gone"] }),
  task("fitting", "rail", "canceled"),
  task("delivery", null, "ready", { afterItems: true }),
];
const taskTypes = { "type-cutting": "Cutting", "type-sewing": "Sewing", "type-delivery": "Delivery" };
const view = (properties: Partial<JobViewProperties> = {}) => (
  <JobView
    locale="en"
    job={Promise.resolve(JOB)}
    items={Promise.resolve(ITEMS)}
    tasks={Promise.resolve(TASKS)}
    taskTypes={taskTypes}
    {...properties}
  />
);

test("while on its way, its cards with skeletons", () => {
  render(view({ job: new Promise(() => {}), items: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { name: "Items" })).toBeTruthy();
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBe(2);
});

test("shows the job, each item with its state and tasks, what each task waits for, and the job's tasks", async () => {
  await act(async () => render(view()));
  expect(screen.getByRole("heading", { name: "LPD-2027-0001 · Living Room" })).toBeTruthy();
  expect(screen.getByText("In Progress")).toBeTruthy();
  expect(screen.getByText("4 January 2027")).toBeTruthy();
  expect(screen.getByText("1 February 2027")).toBeTruthy();
  expect(screen.getByRole("progressbar", { name: "Tasks Done" }).getAttribute("aria-valuenow")).toBe("1");
  const fabric = within(screen.getByRole("heading", { name: "Curtain fabric" }).closest("article")!);
  expect(fabric.getByText("2.5 m")).toBeTruthy();
  expect(fabric.getAllByText("Blocked").length).toBe(2);
  expect(fabric.getByText("Waits For: Cutting")).toBeTruthy();
  const rail = within(screen.getByRole("heading", { name: "Rail" }).closest("article")!);
  expect(rail.getAllByText("Canceled").length).toBe(2);
  expect(rail.getByText("type-fitting")).toBeTruthy();
  const jobTasks = within(screen.getByRole("heading", { name: "Job Tasks" }).closest("section")!);
  expect(jobTasks.getByText("Delivery")).toBeTruthy();
});

test("a job without items, tasks or dates says so, in Portuguese", async () => {
  const bare = { ...JOB, startOn: null, deadlineOn: null, finishEstimateOn: "2027-03-01", state: "draft" as const };
  await act(async () =>
    render(view({ locale: "pt", job: Promise.resolve(bare), items: Promise.resolve([]), tasks: Promise.resolve([]) })),
  );
  expect(screen.getByText("Rascunho")).toBeTruthy();
  expect(screen.getByText("1 de março de 2027")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Ainda sem Artigos" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Tarefas do Trabalho" })).toBeNull();
  expect(screen.queryByRole("progressbar")).toBeNull();
});

test("an item without tasks says so", async () => {
  await act(async () =>
    render(view({ items: Promise.resolve([item("lone", "Cushion")]), tasks: Promise.resolve([]) })),
  );
  expect(
    within(screen.getByRole("heading", { name: "Cushion" }).closest("article")!).getByText("No tasks yet."),
  ).toBeTruthy();
});

test("the client sees the job, its progress and each item's state, without the tasks", async () => {
  await act(async () => render(view({ audience: "client" })));
  expect(screen.getByRole("progressbar", { name: "Tasks Done" })).toBeTruthy();
  const fabric = within(screen.getByRole("heading", { name: "Curtain fabric" }).closest("article")!);
  expect(fabric.getByText("Blocked")).toBeTruthy();
  expect(screen.queryByText("Cutting")).toBeNull();
  expect(screen.queryByRole("heading", { name: "Job Tasks" })).toBeNull();
});
