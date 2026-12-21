import { addDays } from "@sharadox/time-web-library/day-add";
import { orderTasks } from "@sharadox/work-web-library/feed-order";
import type {
  Estimate,
  EstimateOptions,
  EstimateTask,
  JobEstimate,
  TaskEstimate,
  Worker,
} from "@sharadox/work-web-library/job-estimate/type";
import { isWorkday, nextWorkday } from "@sharadox/work-web-library/workday";

/** A moment in work time: a date and the minutes of its working hours already behind. */
interface Position {
  date: string;
  minute: number;
}

/** A placement on one worker: where it starts and ends, and each day's new fill level. */
interface Placement {
  startOn: string;
  finish: Position;
  fills: [string, number][];
}

/** How many days "unknown" materials are counted as. */
const UNKNOWN_MATERIAL_DAYS = 7;

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const later = (a: Position, b: Position) => (a.date > b.date || (a.date === b.date && a.minute >= b.minute) ? a : b);
const before = (a: Position, b: Position) => a.date < b.date || (a.date === b.date && a.minute < b.minute);

/**
 * When every open task of every accepted job is expected to be done: a deterministic list schedule. Tasks are taken
 * in the global feed order (a task's dependencies first); each goes to the worker (its assignees, else anyone with one
 * of its Roles) who finishes it first, filling each worker's workdays (the configured hours, absences aside) and
 * starting no earlier than today, its dependencies' finish, its available date, its materials' arrival (unknown: a week,
 * uncertain) and its appointment. A started task has half its duration left; a task without duration takes no time;
 * one nobody can do sits at its earliest workday and makes its job uncertain. A job finishes with its last task.
 *
 * @example
 * const { jobs } = estimateJobs(tasks, { today: "2027-01-04", workers, workdays, hours: ["09:00", "17:00"], deadlineWindowDays: 7 });
 */
export function estimateJobs(tasks: readonly EstimateTask[], options: EstimateOptions): Estimate {
  const { today, workers, workdays, hours } = options;
  const capacity = minutesOf(hours[1]) - minutesOf(hours[0]);
  if (capacity <= 0) throw new RangeError("A workday needs working hours.");
  if (workdays.length === 0) throw new RangeError("There is no workday.");
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const fill = new Map<Worker, Map<string, number>>(workers.map((worker) => [worker, new Map()]));
  const finishes = new Map<string, Position>();
  const spans = new Map<string, TaskEstimate>();
  const uncertain = new Set<string>();
  const visiting = new Set<string>();
  const normalize = ({ date, minute }: Position): Position =>
    minute >= capacity ? { date: addDays(date, 1), minute: 0 } : { date, minute };
  const works = (worker: Worker, date: string) =>
    isWorkday(date, workdays) && !worker.absences.some(({ startsOn, endsOn }) => startsOn <= date && date <= endsOn);

  const placeOn = (worker: Worker, from: Position, minutes: number): Placement => {
    const levels = fill.get(worker) as Map<string, number>;
    const fills: [string, number][] = [];
    let { date, minute } = from;
    let left = minutes;
    let startOn: string | undefined;
    for (;;) {
      const level = Math.max(levels.get(date) ?? 0, minute);
      if (works(worker, date) && level < capacity) {
        startOn ??= date;
        const taken = Math.min(capacity - level, left);
        left -= taken;
        fills.push([date, level + taken]);
        if (left === 0) return { startOn, finish: { date, minute: level + taken }, fills };
      }
      date = addDays(date, 1);
      minute = 0;
    }
  };

  const place = (task: EstimateTask) => {
    if (finishes.has(task.id) || visiting.has(task.id)) return;
    visiting.add(task.id);
    let earliest: Position = { date: today, minute: 0 };
    for (const requiredId of task.requiredTaskIds) {
      const required = byId.get(requiredId);
      if (required === undefined) continue;
      place(required);
      const finish = finishes.get(requiredId);
      if (finish !== undefined) earliest = later(earliest, finish);
    }
    visiting.delete(task.id);
    let material = task.materialExpectedOn;
    if (material === "unknown") {
      material = addDays(today, UNKNOWN_MATERIAL_DAYS);
      uncertain.add(task.jobId);
    }
    for (const date of [task.availableOn, task.appointmentOn, material])
      if (date !== null) earliest = later(earliest, { date, minute: 0 });
    earliest = normalize(earliest);
    const minutes = task.state === "started" ? Math.ceil(task.durationMinutes / 2) : task.durationMinutes;
    const candidates = workers.filter((worker) =>
      task.assigneeIds.length > 0
        ? task.assigneeIds.includes(worker.accountId)
        : worker.roleIds.some((roleId) => task.roleIds.includes(roleId)),
    );
    if (minutes <= 0 || candidates.length === 0) {
      if (minutes > 0) uncertain.add(task.jobId);
      const date = nextWorkday(earliest.date, workdays);
      const at = date === earliest.date ? earliest : { date, minute: 0 };
      finishes.set(task.id, at);
      spans.set(task.id, { startOn: date, finishOn: date });
      return;
    }
    let best: { worker: Worker; placement: Placement } | undefined;
    for (const worker of candidates) {
      const placement = placeOn(worker, earliest, minutes);
      if (best === undefined || before(placement.finish, best.placement.finish)) best = { worker, placement };
    }
    const { worker, placement } = best as { worker: Worker; placement: Placement };
    const levels = fill.get(worker) as Map<string, number>;
    for (const [date, level] of placement.fills) levels.set(date, level);
    finishes.set(task.id, normalize(placement.finish));
    spans.set(task.id, { startOn: placement.startOn, finishOn: placement.finish.date });
  };

  for (const { task } of orderTasks(tasks, options)) place(task as EstimateTask);

  const jobs = new Map<string, JobEstimate>();
  for (const task of tasks) {
    const { finishOn } = spans.get(task.id) as TaskEstimate;
    const job = jobs.get(task.jobId);
    if (job === undefined || finishOn > job.finishOn)
      jobs.set(task.jobId, { jobId: task.jobId, finishOn, uncertain: uncertain.has(task.jobId) });
  }
  return {
    jobs: [...jobs.values()].sort((a, b) => (a.jobId < b.jobId ? -1 : 1)),
    tasks: spans,
  };
}
