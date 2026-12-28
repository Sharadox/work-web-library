// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { FeedView } from "@sharadox/work-web-library/feed-view";
import type { Feed, FeedEntry, FeedTask } from "@sharadox/work-web-library/feed-order/type";
import type { FeedViewProperties } from "@sharadox/work-web-library/feed-view/type";
import type { TimeEntry } from "@sharadox/work-web-library/time-entry/type";

afterEach(cleanup);

const task = (id: string, state: FeedTask["state"], extra: Partial<FeedTask> = {}): FeedTask => ({
  id,
  jobId: "job",
  jobNumber: "1001",
  clientId: "client",
  itemId: "item",
  itemPosition: 0,
  position: 0,
  taskTypeId: `type-${id}`,
  roleIds: [],
  assigneeIds: [],
  state,
  jobPriority: 0,
  taskPriority: 0,
  deadline: null,
  acceptedAt: null,
  sentAt: null,
  jobCreatedAt: new Date("2027-01-01T00:00:00Z"),
  availableOn: null,
  blockers: [],
  beforeAcceptance: false,
  jobAccepted: true,
  ...extra,
});
const entry = (value: FeedTask, extra: Partial<FeedEntry> = {}): FeedEntry => ({
  task: value,
  priority: 0,
  deadline: null,
  urgent: false,
  blockers: [],
  ...extra,
});
const FEED: Feed = {
  now: [
    entry(task("sewing", "started")),
    entry(task("cutting", "ready", { itemId: null }), { urgent: true, deadline: "2027-01-06" }),
  ],
  next: [
    entry(task("upholstery", "blocked"), {
      blockers: [{ kind: "material", subjectId: "m", expectedOn: "2027-01-08" }],
    }),
  ],
  onHold: [entry(task("fitting", "on-hold"))],
  assignedToOthers: [entry(task("delivery", "ready"))],
};
const names = {
  taskTypes: {
    "type-sewing": "Sewing",
    "type-cutting": "Cutting",
    "type-upholstery": "Upholstery",
    "type-fitting": "Fitting",
    "type-delivery": "Delivery",
  },
  items: { item: "Living room sofa" },
};
const actions = () => ({
  onStart: vi.fn(async () => null),
  onFinish: vi.fn(async () => null),
  onHold: vi.fn(async () => null),
  onResume: vi.fn(async () => null),
  onPutFirst: vi.fn(async () => null),
});
const view = (properties: Partial<FeedViewProperties> & ReturnType<typeof actions>) => (
  <ToastProvider label="Communications" dismissLabel="Dismiss">
    <FeedView locale="en" feed={Promise.resolve(FEED)} names={names} jobHref="/en/job/" {...properties} />
  </ToastProvider>
);
const card = (name: string) => screen.getByRole("heading", { name }).closest("article")!;

test("while on its way, its sections and a skeleton", () => {
  render(view({ ...actions(), feed: new Promise(() => {}) }));
  expect(screen.getByRole("heading", { name: "Now" })).toBeTruthy();
  expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
});

test("shows Now, Next, On Hold and Assigned to Others, each task with its state, item, job and what it waits for", async () => {
  await act(async () => render(view(actions())));
  for (const section of ["Now", "Next", "On Hold", "Assigned to Others"])
    expect(screen.getByRole("heading", { name: section })).toBeTruthy();
  const sewing = within(card("Sewing"));
  expect(sewing.getByText("Started")).toBeTruthy();
  expect(sewing.getByText("Living room sofa")).toBeTruthy();
  expect(sewing.getByRole("link", { name: "Job 1001" }).getAttribute("href")).toBe("/en/job/job");
  const cutting = within(card("Cutting"));
  expect(cutting.getByText("Urgent")).toBeTruthy();
  expect(cutting.getByText("Due 6 January 2027")).toBeTruthy();
  expect(within(card("Upholstery")).getByText("Waits For: Material")).toBeTruthy();
  expect(within(card("Delivery")).queryByRole("button")).toBeNull();
});

test("a task's actions sit in one row at the end of its card: Start, Hold and Finish, then More", async () => {
  await act(async () => render(view({ ...actions(), onNoteAdd: vi.fn(async () => null) })));
  const cutting = card("Cutting");
  const row = cutting.querySelector("[data-task-actions]")!;
  expect([...row.querySelectorAll("button")].map((button) => button.textContent)).toEqual([
    "Start",
    "Hold",
    "Finish",
    "",
  ]);
  expect(row.parentElement!.lastElementChild).toBe(row);
  expect(within(card("Sewing")).getByRole("button", { name: "Hold" })).toBeTruthy();
  expect(within(card("Fitting")).queryByRole("button", { name: "Hold" })).toBeNull();
});

test("starting, finishing and resuming show at once, and go back when refused", async () => {
  const given = actions();
  given.onStart.mockResolvedValueOnce({ reason: "task-blocked" } as never);
  await act(async () => render(view(given)));
  await act(async () => fireEvent.click(within(card("Cutting")).getByRole("button", { name: "Start" })));
  expect(given.onStart).toHaveBeenCalledWith("cutting");
  expect(screen.getByText("This task is waiting for something else.")).toBeTruthy();
  expect(within(card("Cutting")).getByText("Ready")).toBeTruthy();
  await act(async () => fireEvent.click(within(card("Cutting")).getByRole("button", { name: "Start" })));
  expect(within(card("Cutting")).getByText("Started")).toBeTruthy();
  expect(screen.getByText("Started.")).toBeTruthy();
  await act(async () => fireEvent.click(within(card("Sewing")).getByRole("button", { name: "Finish" })));
  expect(given.onFinish).toHaveBeenCalledWith("sewing");
  expect(screen.queryByRole("heading", { name: "Sewing" })).toBeNull();
  await act(async () => fireEvent.click(within(card("Fitting")).getByRole("button", { name: "Resume" })));
  expect(given.onResume).toHaveBeenCalledWith("fitting");
  expect(within(card("Fitting")).getByText("Ready")).toBeTruthy();
});

test("putting on hold asks why, and Put First moves the task to the top", async () => {
  const given = actions();
  await act(async () => render(view(given)));
  await act(async () => fireEvent.click(within(card("Cutting")).getByRole("button", { name: "More" })));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Put First" })));
  expect(given.onPutFirst).toHaveBeenCalledWith("cutting");
  const now = screen.getByRole("heading", { name: "Now" }).closest("section")!;
  expect(within(now).getAllByRole("heading", { level: 3 })[0]!.textContent).toBe("Cutting");
  await act(async () => fireEvent.click(within(card("Sewing")).getByRole("button", { name: "Hold" })));
  const dialog = screen.getByRole("dialog");
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Save" })));
  expect(given.onHold).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByLabelText("Why Is It on Hold?"), { target: { value: "Waiting for fabric" } });
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Save" })));
  expect(given.onHold).toHaveBeenCalledWith("sewing", "Waiting for fabric");
  expect(within(card("Sewing")).getByText("On Hold")).toBeTruthy();
});

test("cancelling the hold changes nothing", async () => {
  const given = actions();
  await act(async () => render(view(given)));
  await act(async () => fireEvent.click(within(card("Sewing")).getByRole("button", { name: "Hold" })));
  await act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" })));
  expect(given.onHold).not.toHaveBeenCalled();
  expect(within(card("Sewing")).getByText("Started")).toBeTruthy();
});

test("the timer bar shows the running task and stops it; a started task starts the timer", async () => {
  const running: TimeEntry = {
    id: "entry",
    taskId: "sewing",
    jobId: "job",
    staffMemberId: "staff",
    staffMemberName: "Rosa",
    startedAt: new Date("2027-01-04T09:00:00Z"),
    endedAt: null,
    minutes: 30,
    running: true,
    manual: false,
    labor: true,
  };
  const given = { ...actions(), onTimerStart: vi.fn(async () => null), onTimerStop: vi.fn(async () => null) };
  await act(async () => render(view({ ...given, timer: Promise.resolve(running) })));
  const bar = screen.getByRole("region", { name: "Timer" });
  expect(within(bar).getByText("Sewing")).toBeTruthy();
  await act(async () => fireEvent.click(within(bar).getByRole("button", { name: "Stop Timer" })));
  expect(given.onTimerStop).toHaveBeenCalled();
  expect(screen.queryByRole("region", { name: "Timer" })).toBeNull();
  await act(async () => fireEvent.click(within(card("Sewing")).getByRole("button", { name: "Start Timer" })));
  expect(given.onTimerStart).toHaveBeenCalledWith("sewing");
  expect(within(screen.getByRole("region", { name: "Timer" })).getByText("Sewing")).toBeTruthy();
});

test("a refused timer stays as it was; an empty feed says so, in Portuguese", async () => {
  const given = {
    ...actions(),
    onTimerStart: vi.fn(async () => ({ reason: "time-entry-running" })),
    onTimerStop: vi.fn(async () => null),
  };
  await act(async () => render(view({ ...given, timer: Promise.resolve(null) })));
  await act(async () => fireEvent.click(within(card("Sewing")).getByRole("button", { name: "Start Timer" })));
  expect(screen.queryByRole("region", { name: "Timer" })).toBeNull();
  expect(screen.getByText("A timer is already running.")).toBeTruthy();
  cleanup();
  const empty = { now: [], next: [], onHold: [], assignedToOthers: [] };
  await act(async () => render(view({ ...actions(), locale: "pt", feed: Promise.resolve(empty) })));
  expect(screen.getByRole("heading", { name: "Nada Aqui" })).toBeTruthy();
});

test("without a job page or names, the job number and the task type's id; Escape closes the hold; a timer off the feed", async () => {
  const given = { ...actions(), onTimerStop: vi.fn(async () => ({ reason: "time-entry-not-running" })) };
  given.onPutFirst.mockResolvedValueOnce({ reason: "task-missing" } as never);
  const other = { ...FEED.now[0]!, task: { ...FEED.now[0]!.task, id: "elsewhere" } };
  const timer = Promise.resolve({ taskId: other.task.id } as TimeEntry);
  await act(async () => render(view({ ...given, jobHref: undefined, names: { taskTypes: {}, items: {} }, timer })));
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getAllByText("Job 1001").length).toBeGreaterThan(0);
  const bar = screen.getByRole("region", { name: "Timer" });
  expect(within(bar).getByText("Running")).toBeTruthy();
  await act(async () => fireEvent.click(within(bar).getByRole("button", { name: "Stop Timer" })));
  expect(screen.getByText("No timer is running.")).toBeTruthy();
  expect(screen.getByRole("region", { name: "Timer" })).toBeTruthy();
  const sewing = within(card("type-sewing"));
  expect(sewing.queryByRole("button", { name: "Start Timer" })).toBeNull();
  await act(async () => fireEvent.click(sewing.getByRole("button", { name: "More" })));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Put First" })));
  expect(screen.getByText("This task no longer exists.")).toBeTruthy();
  await act(async () => fireEvent.click(sewing.getByRole("button", { name: "Hold" })));
  await act(async () => fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true })));
  expect(given.onHold).not.toHaveBeenCalled();
});

test("each section has an id for a side menu to glide to, the skeleton's too", async () => {
  const { container, unmount } = render(view({ ...actions(), feed: new Promise(() => {}) }));
  const ids = () => [...container.querySelectorAll("section[id]")].map((section) => section.id);
  expect(ids()).toEqual(["now", "next", "on-hold", "assigned-to-others"]);
  unmount();
  const loaded = await act(async () => render(view(actions())));
  expect([...loaded.container.querySelectorAll("section[id]")].map((section) => section.id)).toEqual([
    "now",
    "next",
    "on-hold",
    "assigned-to-others",
  ]);
});

test("each task's materials, drawn by the page, under its details", async () => {
  await act(async () =>
    render(
      view({
        ...actions(),
        renderMaterials: (value) => (value.id === "sewing" ? <p>Velvet · Workshop · F-03</p> : null),
      }),
    ),
  );
  expect(within(card("Sewing")).getByText("Velvet · Workshop · F-03")).toBeTruthy();
  expect(within(card("Cutting")).queryByText("Velvet · Workshop · F-03")).toBeNull();
});

test("without onPutFirst nor onNoteAdd, no More: Hold is already on the card", async () => {
  await act(async () => render(view({ ...actions(), onPutFirst: undefined } as unknown as Parameters<typeof view>[0])));
  expect(within(card("Sewing")).queryByRole("button", { name: "More" })).toBeNull();
  expect(within(card("Sewing")).getByRole("button", { name: "Hold" })).toBeTruthy();
});

test("Add Note in More asks for the note, closes at once with a loader on the card, and says Note Added", async () => {
  const given = { ...actions(), onNoteAdd: vi.fn(async () => null) };
  await act(async () => render(view(given)));
  await act(async () => fireEvent.click(within(card("Sewing")).getByRole("button", { name: "More" })));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Add Note" })));
  const dialog = screen.getByRole("dialog", { name: "Add Note" });
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Save" })));
  expect(given.onNoteAdd).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByLabelText("Note"), { target: { value: "  Use the blue thread.  " } });
  let answer: (value: null) => void = () => {};
  given.onNoteAdd.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Save" })));
  expect(given.onNoteAdd).toHaveBeenCalledWith("sewing", "Use the blue thread.");
  expect(dialog.hasAttribute("data-closing")).toBe(true);
  expect(within(card("Sewing")).getByText("Saving…")).toBeTruthy();
  await act(async () => answer(null));
  expect(screen.getByText("Note added.")).toBeTruthy();
  expect(within(card("Sewing")).queryByText("Saving…")).toBeNull();
});

test("a refused note opens its form again with the text kept and the refusal in words, in Portuguese too; Cancel adds nothing", async () => {
  const given = { ...actions(), onNoteAdd: vi.fn(async () => ({ reason: "note-invalid" })) };
  await act(async () => render(view({ ...given, locale: "pt" })));
  await act(async () => fireEvent.click(within(card("Sewing")).getByRole("button", { name: "Mais" })));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Adicionar Nota" })));
  const dialog = screen.getByRole("dialog", { name: "Adicionar Nota" });
  fireEvent.change(within(dialog).getByLabelText("Nota"), { target: { value: "Linha azul" } });
  await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" })));
  expect(screen.getByText("Escreva a nota, até 10 000 caracteres.")).toBeTruthy();
  const again = screen.getByRole("dialog", { name: "Adicionar Nota" });
  expect((within(again).getByLabelText("Nota") as HTMLTextAreaElement).value).toBe("Linha azul");
  expect(again.hasAttribute("data-closing")).toBe(false);
  await act(async () => fireEvent.click(within(again).getByRole("button", { name: "Cancelar" })));
  expect(again.hasAttribute("data-closing")).toBe(true);
  expect(given.onNoteAdd).toHaveBeenCalledTimes(1);
  await act(async () => fireEvent.click(within(card("Sewing")).getByRole("button", { name: "Mais" })));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Adicionar Nota" })));
  const last = screen.getByRole("dialog", { name: "Adicionar Nota" }) as HTMLDialogElement;
  expect((within(last).getByLabelText("Nota") as HTMLTextAreaElement).value).toBe("");
  await act(async () => fireEvent(last, new Event("cancel", { cancelable: true })));
  expect(last.hasAttribute("data-closing")).toBe(true);
});

test("without onNoteAdd, More has no Add Note", async () => {
  await act(async () => render(view(actions())));
  fireEvent.click(within(card("Sewing")).getByRole("button", { name: "More" }));
  expect(screen.queryByRole("menuitem", { name: "Add Note" })).toBeNull();
});

test("a task's actions come after its details (its name, state and job), as on a phone they show", async () => {
  await act(async () => render(view(actions())));
  const sewing = card("Sewing");
  const name = within(sewing).getByRole("heading", { name: "Sewing" });
  const job = within(sewing).getByRole("link", { name: "Job 1001" });
  const button = within(sewing).getAllByRole("button")[0]!;
  expect(name.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(job.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
