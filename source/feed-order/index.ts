import type {
  Feed,
  FeedEntry,
  FeedFilter,
  FeedOrderOptions,
  FeedSelectOptions,
  FeedTask,
} from "@sharadox/work-web-library/feed-order/type";

const DAY = 86_400_000;

/** Calendar days from one `yyyy-mm-dd` date to another. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** A: when the job's quotation was accepted, else sent, else when the job was created. */
const acceptanceTime = (task: FeedTask) => (task.acceptedAt ?? task.sentAt ?? task.jobCreatedAt).getTime();

/** Ascending, nulls last. */
const compareNullable = <Value extends string | number>(a: Value | null, b: Value | null) => {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
};

const compareText = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);
/** Job numbers by the numbers in them: a running count's 999 before its 1001, "2027/9" before "2027/10". */
const NUMBER_ORDER = new Intl.Collator("en", { numeric: true });

/** Keys 6 to 9: the job's number, the item's position (job tasks after), the task's position and id. */
const comparePlace = (a: FeedTask, b: FeedTask) =>
  NUMBER_ORDER.compare(a.jobNumber, b.jobNumber) ||
  compareNullable(a.itemPosition, b.itemPosition) ||
  a.position - b.position ||
  compareText(a.id, b.id);

const shares = (a: readonly string[], b: readonly string[]) => a.some((value) => b.includes(value));

/**
 * A task with what the feed computes for it: P (`jobPriority + taskPriority`), D, U (urgent: D at most
 * `deadlineWindowDays` away, overdue included) and its blockers.
 *
 * @example
 * rankTask(task, { today: "2027-01-04", deadlineWindowDays: 7 }); // { task, priority: 1, deadline: "2027-01-08", urgent: true, blockers: [] }
 */
export function rankTask(task: FeedTask, { today, deadlineWindowDays }: FeedOrderOptions): FeedEntry {
  return {
    task,
    priority: task.jobPriority + task.taskPriority,
    deadline: task.deadline,
    urgent: task.deadline !== null && daysBetween(today, task.deadline) <= deadlineWindowDays,
    blockers: task.blockers,
  };
}

/**
 * The feed's order of two tasks, by its keys in turn: started before the rest, P descending, urgent first, D ascending
 * (absent last), A ascending, the job's number, the item's position (job tasks after the items), the task's position,
 * its id. Negative when `a` comes first.
 *
 * @example
 * entries.sort(compareFeedTasks);
 */
export function compareFeedTasks(a: FeedEntry, b: FeedEntry): number {
  return (
    Number(b.task.state === "started") - Number(a.task.state === "started") ||
    b.priority - a.priority ||
    Number(b.urgent) - Number(a.urgent) ||
    compareNullable(a.deadline, b.deadline) ||
    acceptanceTime(a.task) - acceptanceTime(b.task) ||
    comparePlace(a.task, b.task)
  );
}

/**
 * Every task in the global feed order (Now's keys, whoever may do it), as the estimate takes them.
 *
 * @example
 * orderTasks(tasks, { today: "2027-01-04", deadlineWindowDays: 7 }).map((entry) => entry.task.id);
 */
export function orderTasks(tasks: readonly FeedTask[], options: FeedOrderOptions): FeedEntry[] {
  return tasks.map((task) => rankTask(task, options)).sort(compareFeedTasks);
}

/** The earliest date a task could become ready: the latest of its available date and its blockers' expected dates. */
const readyDate = (entry: FeedEntry) => {
  let latest = entry.task.availableOn;
  for (const blocker of entry.blockers)
    if (blocker.expectedOn !== null && (latest === null || blocker.expectedOn > latest)) latest = blocker.expectedOn;
  return latest;
};

const passes = (task: FeedTask, filter: FeedFilter, today: string) =>
  (filter.taskTypeIds === undefined || filter.taskTypeIds.includes(task.taskTypeId)) &&
  (filter.roleIds === undefined || shares(task.roleIds, filter.roleIds)) &&
  (filter.jobIds === undefined || filter.jobIds.includes(task.jobId)) &&
  (filter.clientIds === undefined || filter.clientIds.includes(task.clientId)) &&
  (filter.from === undefined || task.deadline === null || task.deadline >= filter.from) &&
  (filter.to === undefined || (task.availableOn ?? today) <= filter.to);

/**
 * A person's feed from the open tasks of jobs that aren't canceled. A task with assignees is theirs alone (others
 * with one of its Roles see it under Assigned to Others); one without is theirs when one of their Roles performs it and
 * its job is accepted or its task type may come before acceptance. Now holds started then ready tasks; Next blocked
 * ones and those scheduled within `showUpcomingDays`, by the earliest date they could become ready (unknown last),
 * then Now's keys; on hold tasks their own list.
 *
 * @example
 * const { now, next } = selectFeed(tasks, { accountId, roleIds, today: "2027-01-04", deadlineWindowDays: 7, showUpcomingDays: 14 });
 */
export function selectFeed(tasks: readonly FeedTask[], options: FeedSelectOptions): Feed {
  const { accountId, roleIds, today, showUpcomingDays, filter = {} } = options;
  const feed: Feed = { now: [], next: [], onHold: [], assignedToOthers: [] };
  for (const task of tasks) {
    if (!passes(task, filter, today)) continue;
    const withRole = shares(task.roleIds, roleIds);
    if (task.assigneeIds.length > 0 && !task.assigneeIds.includes(accountId)) {
      if (withRole) feed.assignedToOthers.push(rankTask(task, options));
      continue;
    }
    if (task.assigneeIds.length === 0 && !(withRole && (task.jobAccepted || task.beforeAcceptance))) continue;
    const entry = rankTask(task, options);
    if (task.state === "started" || task.state === "ready") feed.now.push(entry);
    else if (task.state === "on-hold") feed.onHold.push(entry);
    else if (task.state === "blocked" || daysBetween(today, task.availableOn ?? today) <= showUpcomingDays)
      feed.next.push(entry);
  }
  feed.now.sort(compareFeedTasks);
  feed.onHold.sort(compareFeedTasks);
  feed.next.sort((a, b) => compareNullable(readyDate(a), readyDate(b)) || compareFeedTasks(a, b));
  feed.assignedToOthers.sort((a, b) => comparePlace(a.task, b.task));
  return feed;
}

/**
 * The task priority that puts a task of a job first ("Put First"): the highest P of the feed plus one, less the job's
 * priority (0 for an empty feed).
 *
 * @example
 * firstPriority(feed.now, 2); // with a highest P of 3: 2
 */
export function firstPriority(entries: readonly { priority: number }[], jobPriority: number): number {
  const highest = entries.length === 0 ? 0 : Math.max(...entries.map((entry) => entry.priority));
  return highest + 1 - jobPriority;
}
