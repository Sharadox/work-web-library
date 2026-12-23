import { z } from "zod";
import { readFeed } from "@sharadox/work-web-library/feed-read";
import { addTaskDependency } from "@sharadox/work-web-library/task-dependency-add";
import { removeTaskDependency } from "@sharadox/work-web-library/task-dependency-remove";
import { assignTask } from "@sharadox/work-web-library/task-assign";
import { cancelTask } from "@sharadox/work-web-library/task-cancel";
import { createTask } from "@sharadox/work-web-library/task-create";
import { setTaskDeadline } from "@sharadox/work-web-library/task-deadline-set";
import { finishTask } from "@sharadox/work-web-library/task-finish";
import { putTaskFirst } from "@sharadox/work-web-library/task-first-put";
import { holdTask } from "@sharadox/work-web-library/task-hold";
import { listTasks } from "@sharadox/work-web-library/task-list";
import { addTaskNote } from "@sharadox/work-web-library/task-note-add";
import { setTaskPriority } from "@sharadox/work-web-library/task-priority-set";
import { readTask } from "@sharadox/work-web-library/task-read";
import { reopenTask } from "@sharadox/work-web-library/task-reopen";
import { resumeTask } from "@sharadox/work-web-library/task-resume";
import { startTask } from "@sharadox/work-web-library/task-start";
import { setTaskStart } from "@sharadox/work-web-library/task-start-set";
import { TASK_STATES } from "@sharadox/work-web-library/task-state";
import { unassignTask } from "@sharadox/work-web-library/task-unassign";
import { NOTE_MAXIMUM_LENGTH, REASON_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { estimateWork } from "@sharadox/work-web-library/work-estimate";
import { requireCallerAccount } from "@sharadox/work-web-library/operation-context";
import { declareOperation } from "@sharadox/work-web-library/work-operation";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { OperationContext } from "@sharadox/work-web-library/operation-context/type";
import type { TaskOperationOptions } from "@sharadox/work-web-library/task-operation/type";

const id = z.uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (maximum: number) => z.string().max(maximum * 2);
const list = <Item extends z.ZodType>(item: Item) => z.array(item).max(100);
const priority = z.number().int();
const none = z.null();
const taskInput = z.object({ taskId: id });
const delivered = z.object({ jobDelivered: z.boolean() });

const blocker = z.object({
  kind: z.enum(["dependency", "material", "approval", "payment", "appointment"]),
  subjectId: z.string().nullable(),
  expectedOn: date.nullable(),
});
const fact = z.object({ at: z.date(), by: id.nullable() });
const summary = z.object({
  id,
  jobId: id,
  itemId: id.nullable(),
  taskTypeId: id,
  position: z.number().int(),
  afterItems: z.boolean(),
  state: z.enum(TASK_STATES),
  blockers: z.array(blocker),
  availableOn: date.nullable(),
  startOn: date.nullable(),
  deadline: date.nullable(),
  priority: priority.nullable(),
  assigneeIds: z.array(id),
  requiredTaskIds: z.array(id),
  createdAt: z.date(),
});
const detail = summary.extend({
  templateId: id.nullable(),
  jobTemplateId: id.nullable(),
  notes: z.array(z.object({ id, text: z.string(), createdAt: z.date(), createdBy: id.nullable() })),
  started: fact.nullable(),
  finished: fact.nullable(),
  canceled: fact.nullable(),
  hold: fact.extend({ reason: z.string() }).nullable(),
  reopened: z.array(fact.extend({ reason: z.string() })),
});
const feedTask = z.object({
  id,
  jobId: id,
  jobNumber: z.string(),
  clientId: id,
  itemId: id.nullable(),
  itemPosition: z.number().int().nullable(),
  position: z.number().int(),
  taskTypeId: id,
  roleIds: z.array(id).readonly(),
  assigneeIds: z.array(id).readonly(),
  state: z.enum(["on-hold", "started", "blocked", "scheduled", "ready"]),
  jobPriority: priority,
  taskPriority: priority,
  deadline: date.nullable(),
  acceptedAt: z.date().nullable(),
  sentAt: z.date().nullable(),
  jobCreatedAt: z.date(),
  availableOn: date.nullable(),
  blockers: z.array(blocker).readonly(),
  beforeAcceptance: z.boolean(),
  jobAccepted: z.boolean(),
});
const entry = z.object({
  task: feedTask,
  priority,
  deadline: date.nullable(),
  urgent: z.boolean(),
  blockers: z.array(blocker).readonly(),
});
/** The caller, from the trusted context: their Account and Roles. */
const caller = (context: OperationContext) => ({ accountId: requireCallerAccount(context), roleIds: context.roleIds });
const filter = z
  .object({
    taskTypeIds: list(id).optional(),
    roleIds: list(id).optional(),
    jobIds: list(id).optional(),
    clientIds: list(id).optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .optional();
const target = z
  .object({ itemId: id.optional(), jobId: id.optional() })
  .refine((value) => (value.itemId === undefined) !== (value.jobId === undefined), "give an itemId or a jobId");

/**
 * The task and feed operations, each declared once for an application's operation registry (its API routes, server
 * actions, OpenAPI and `llms.txt`): `task-list`, `task-read`, `task-create`, `task-update` (adds a note),
 * `task-start`, `task-finish`, `task-hold`, `task-resume`, `task-reopen`, `task-cancel`, `task-assign`,
 * `task-unassign`, `task-priority-set`, `task-first-put`, `task-start-set`, `task-deadline-set`,
 * `task-dependency-add`, `task-dependency-remove`, `feed-read` and `feed-estimate-read`. Each names the way of the
 * Action it needs (the application picks `task`, `assigned-task` or `priority`); `feed-read` and `task-first-put` act
 * for the caller, whose Account and Roles come from the trusted context, never from the input. A
 * `WorkRefusal` is answered as a refusal (`{ "refused": reason }`). `options` are the feed's (the company's clock,
 * time zone, workdays, hours and windows, and other libraries' blockers and dates) and `readWorkers` for the estimate.
 *
 * @example
 * const operations = createTaskOperations({ ...feedOptions, readWorkers });
 * const finish = operations["task-finish"];
 * await finish.run(database, finish.input.parse({ taskId })); // { jobDelivered: false }
 */
export function createTaskOperations(options: TaskOperationOptions) {
  return {
    "task-list": declareOperation({
      name: "task-list",
      way: "read",
      description:
        "Lists every task of a job (its items' tasks in the items' order, then the job's own) or of one item, with each task's state, blockers, dates, priority, assignees and dependencies.",
      input: target,
      output: z.array(summary),
      run: (database, { itemId, jobId }) =>
        listTasks(database, itemId !== undefined ? { itemId } : { jobId: jobId! }, options),
    }),
    "task-read": declareOperation({
      name: "task-read",
      way: "read",
      description:
        "Reads one task: its state, blockers, available date, own start, deadline and priority, assignees, dependencies, the template that made it, its notes, and when it was started, finished, canceled, put on hold or reopened, and by whom.",
      input: taskInput,
      output: detail,
      run: async (database, { taskId }) => {
        const found = await readTask(database, taskId, options);
        if (!found) throw new WorkRefusal("task-missing", { taskId });
        return found;
      },
    }),
    "task-create": declareOperation({
      name: "task-create",
      way: "create",
      description:
        "Adds a task by hand to an item or to the job (give one of itemId and jobId), of a task type, at a position (after the others when absent), with an optional first note.",
      input: z
        .object({
          itemId: id.optional(),
          jobId: id.optional(),
          taskTypeId: id,
          position: z.number().int().min(0).optional(),
          note: text(NOTE_MAXIMUM_LENGTH).optional(),
        })
        .refine((value) => (value.itemId === undefined) !== (value.jobId === undefined), "give an itemId or a jobId"),
      output: z.object({ taskId: id }),
      run: async (database, { itemId, jobId, ...rest }) => ({
        taskId: await createTask(database, itemId !== undefined ? { itemId, ...rest } : { jobId: jobId!, ...rest }),
      }),
    }),
    "task-update": declareOperation({
      name: "task-update",
      way: "write",
      description: "Adds a note to a task.",
      input: z.object({ taskId: id, note: text(NOTE_MAXIMUM_LENGTH) }),
      output: z.object({ noteId: id }),
      run: async (database, { taskId, note }) => ({ noteId: await addTaskNote(database, { taskId, text: note }) }),
    }),
    "task-start": declareOperation({
      name: "task-start",
      way: "write",
      description:
        "Starts a ready task, and the caller's timer on it (when a staff member is linked to their Account; a timer running on another task stops), so the time reports count the work.",
      input: taskInput,
      output: none,
      run: async (database, input, context) => {
        await startTask(database, { ...input, accountId: context.accountId }, options);
        return null;
      },
    }),
    "task-finish": declareOperation({
      name: "task-finish",
      way: "write",
      description: "Finishes a ready or started task; answers whether that completed its job, which is then delivered.",
      input: taskInput,
      output: delivered,
      run: (database, input) => finishTask(database, input, options),
    }),
    "task-hold": declareOperation({
      name: "task-hold",
      way: "write",
      description:
        "Puts a ready, started, scheduled or blocked task on hold, with the reason; the timers running on it stop.",
      input: z.object({ taskId: id, reason: text(REASON_MAXIMUM_LENGTH) }),
      output: none,
      run: async (database, input) => {
        await holdTask(database, input, options);
        return null;
      },
    }),
    "task-resume": declareOperation({
      name: "task-resume",
      way: "write",
      description: "Resumes a task on hold; a task that had been started gets the caller's timer again.",
      input: taskInput,
      output: none,
      run: async (database, input, context) => {
        await resumeTask(database, { ...input, accountId: context.accountId }, options);
        return null;
      },
    }),
    "task-reopen": declareOperation({
      name: "task-reopen",
      way: "write",
      description: "Reopens a finished task, with the reason; it is open and started again.",
      input: z.object({ taskId: id, reason: text(REASON_MAXIMUM_LENGTH) }),
      output: none,
      run: async (database, input) => {
        await reopenTask(database, input, options);
        return null;
      },
    }),
    "task-cancel": declareOperation({
      name: "task-cancel",
      way: "write",
      description: "Cancels an open task; answers whether the tasks left completed its job, which is then delivered.",
      input: taskInput,
      output: delivered,
      run: (database, input) => cancelTask(database, input, options),
    }),
    "task-assign": declareOperation({
      name: "task-assign",
      way: "write",
      description: "Assigns an open task to an Account: only its assignees then have it in their feeds.",
      input: z.object({ taskId: id, accountId: id }),
      output: none,
      run: async (database, input) => {
        await assignTask(database, input);
        return null;
      },
    }),
    "task-unassign": declareOperation({
      name: "task-unassign",
      way: "write",
      description: "Takes an Account off a task's assignees.",
      input: z.object({ taskId: id, accountId: id }),
      output: none,
      run: async (database, input) => {
        await unassignTask(database, input);
        return null;
      },
    }),
    "task-priority-set": declareOperation({
      name: "task-priority-set",
      way: "write",
      description:
        "Sets a task's own priority (added to its job's: higher comes first in the feed, negative sinks), or removes it with null.",
      input: z.object({ taskId: id, value: priority.nullable() }),
      output: none,
      run: async (database, input) => {
        await setTaskPriority(database, input);
        return null;
      },
    }),
    "task-first-put": declareOperation({
      name: "task-first-put",
      way: "write",
      description:
        "Puts a task first in the caller's feed: its priority becomes one above the highest other; answers the task priority set.",
      input: z.object({ taskId: id }),
      output: z.object({ value: priority }),
      run: async (database, { taskId }, context) => ({
        value: await putTaskFirst(database, { taskId, ...caller(context) }, options),
      }),
    }),
    "task-start-set": declareOperation({
      name: "task-start-set",
      way: "write",
      description: "Sets the day before which a task isn't ready (yyyy-mm-dd), or removes it with null.",
      input: z.object({ taskId: id, startsOn: date.nullable() }),
      output: none,
      run: async (database, input) => {
        await setTaskStart(database, input);
        return null;
      },
    }),
    "task-deadline-set": declareOperation({
      name: "task-deadline-set",
      way: "write",
      description: "Sets the day a task is due (yyyy-mm-dd), or removes it with null.",
      input: z.object({ taskId: id, dueOn: date.nullable() }),
      output: none,
      run: async (database, input) => {
        await setTaskDeadline(database, input);
        return null;
      },
    }),
    "task-dependency-add": declareOperation({
      name: "task-dependency-add",
      way: "write",
      description:
        "Makes a task wait for another task of the same job until it is finished or canceled; refuses a loop.",
      input: z.object({ taskId: id, requiredTaskId: id }),
      output: none,
      run: async (database, input) => {
        await addTaskDependency(database, input);
        return null;
      },
    }),
    "task-dependency-remove": declareOperation({
      name: "task-dependency-remove",
      way: "write",
      description: "Stops a task waiting for another.",
      input: z.object({ taskId: id, requiredTaskId: id }),
      output: none,
      run: async (database, input) => {
        await removeTaskDependency(database, input);
        return null;
      },
    }),
    "feed-read": declareOperation({
      name: "feed-read",
      way: "read",
      description:
        "Reads the caller's feed of tasks: Now (started, then ready), Next (blocked, and scheduled soon, with what each waits for), On Hold, and Assigned to Others, in priority order, optionally filtered by task type, Role, job, client and dates.",
      input: z.object({ filter }),
      output: z.object({
        now: z.array(entry),
        next: z.array(entry),
        onHold: z.array(entry),
        assignedToOthers: z.array(entry),
      }),
      run: (database, { filter: given }, context) =>
        readFeed(database, { ...caller(context), ...(given ? { filter: given } : {}) }, options),
    }),
    "feed-estimate-read": declareOperation({
      name: "feed-estimate-read",
      way: "read",
      description:
        "Estimates when every accepted job will be done, and each open task's start and finish, from the workers' capacity, the order of the feed, dependencies, dates and materials; uncertain jobs show as a week.",
      input: z.object({}),
      output: z.object({
        jobs: z.array(z.object({ jobId: id, finishOn: date, uncertain: z.boolean() })),
        tasks: z.array(z.object({ taskId: id, startOn: date, finishOn: date })),
      }),
      run: async (database) => {
        const { jobs, tasks } = await estimateWork(database, { workers: await options.readWorkers(database) }, options);
        return {
          jobs,
          tasks: [...tasks].map(([taskId, { startOn, finishOn }]) => ({ taskId, startOn, finishOn })),
        };
      },
    }),
  };
}
