import type { DeadlinePropagateOptions, DeadlineTask } from "@sharadox/work-web-library/deadline-propagate/type";
import { durationWorkdays, isWorkday, subtractWorkdays } from "@sharadox/work-web-library/workday";

const earliest = (dates: readonly (string | null | undefined)[]): string | undefined => {
  let first: string | undefined;
  for (const date of dates) if (date != null && (first === undefined || date < first)) first = date;
  return first;
};

/**
 * Every task's effective deadline D (`yyyy-mm-dd`), by task id, absent when no deadline applies: the earliest of its
 * own deadline, its job's deadline, and, for each task depending on it, that task's D minus that task's duration in
 * workdays (counted from the workday on or before its D). Tasks depending on one outside the list impose nothing; a
 * cycle is cut where it closes.
 *
 * @example
 * propagateDeadlines(tasks, { workdays: ["monday", "tuesday", "wednesday", "thursday", "friday"] }).get(sewingId); // "2027-01-12"
 */
export function propagateDeadlines(
  tasks: readonly DeadlineTask[],
  { workdays }: DeadlinePropagateOptions,
): Map<string, string> {
  const dependents = new Map<string, DeadlineTask[]>();
  for (const task of tasks)
    for (const requiredId of task.requiredTaskIds)
      dependents.set(requiredId, [...(dependents.get(requiredId) ?? []), task]);
  const latest = new Map<string, string | undefined>();
  const visiting = new Set<string>();
  const latestFinish = (task: DeadlineTask): string | undefined => {
    if (latest.has(task.id)) return latest.get(task.id);
    visiting.add(task.id);
    const limits = (dependents.get(task.id) ?? [])
      .filter((dependent) => !visiting.has(dependent.id))
      .map((dependent) => {
        const finish = latestFinish(dependent);
        const days = durationWorkdays(dependent.durationMinutes);
        if (finish === undefined || days === 0) return finish;
        const last = isWorkday(finish, workdays) ? finish : subtractWorkdays(finish, 1, workdays);
        return subtractWorkdays(last, days, workdays);
      });
    visiting.delete(task.id);
    const result = earliest([task.deadline, task.jobDeadline, ...limits]);
    latest.set(task.id, result);
    return result;
  };
  const deadlines = new Map<string, string>();
  for (const task of tasks) {
    const deadline = latestFinish(task);
    if (deadline !== undefined) deadlines.set(task.id, deadline);
  }
  return deadlines;
}
