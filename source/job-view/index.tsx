import { Suspense, use } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { EmptyState } from "@sharadox/interface-web-library/empty-state";
import { ProgressBar } from "@sharadox/interface-web-library/progress-bar";
import { Skeleton } from "@sharadox/interface-web-library/skeleton";
import { StatusBadge } from "@sharadox/interface-web-library/status-badge";
import { readItemState } from "@sharadox/work-web-library/item-state";
import { say, STATE_TONES, WORK_WORDS, writeDay, writeQuantity } from "@sharadox/work-web-library/work-words";
import styles from "./index.module.scss";
import type { JobViewProperties } from "@sharadox/work-web-library/job-view/type";
import type { TaskSummary } from "@sharadox/work-web-library/task/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

/** The job's heading, state, dates and progress. */
function JobHeader({ locale, job, tasks }: Pick<JobViewProperties, "locale" | "job" | "tasks">) {
  const value = use(job);
  const counted = use(tasks).filter((task) => task.state !== "canceled");
  const finished = counted.filter((task) => task.state === "finished").length;
  const dates = [
    [WORK_WORDS.job.start, value.startOn],
    [WORK_WORDS.job.deadline, value.deadlineOn],
    [WORK_WORDS.job.estimate, value.finishEstimateOn],
  ] as const;
  return (
    <Card>
      <div className={styles.header}>
        <h1 className={styles.title}>
          {value.number} · {value.title}
        </h1>
        <StatusBadge tone={STATE_TONES.job[value.state]}>{say(WORK_WORDS.jobState[value.state], locale)}</StatusBadge>
        <dl className={styles.dates}>
          {dates
            .filter(([, day]) => day !== null)
            .map(([label, day]) => (
              <div key={label.en} className={styles.date}>
                <dt>{say(label, locale)}</dt>
                <dd>{writeDay(day!, locale)}</dd>
              </div>
            ))}
        </dl>
        {counted.length > 0 && (
          <ProgressBar
            label={say(WORK_WORDS.job.progress, locale)}
            value={finished}
            max={counted.length}
            valueText={`${finished} ${say(WORK_WORDS.job.of, locale)} ${counted.length}`}
          />
        )}
      </div>
    </Card>
  );
}

/** Tasks as a list: each one's name, state and the tasks it waits for. */
function TaskList({
  locale,
  tasks,
  all,
  taskTypes,
}: {
  locale: WorkLocale;
  tasks: TaskSummary[];
  all: TaskSummary[];
  taskTypes: JobViewProperties["taskTypes"];
}) {
  const name = (task: TaskSummary) => taskTypes[task.taskTypeId] ?? task.taskTypeId;
  if (tasks.length === 0) return <span className={styles.soft}>{say(WORK_WORDS.job.noTasks, locale)}</span>;
  return (
    <ol className={styles.tasks}>
      {tasks.map((task) => {
        const waits = all.filter((other) => task.requiredTaskIds.includes(other.id)).map(name);
        return (
          <li key={task.id} className={styles.task}>
            <span className={styles.name}>{name(task)}</span>
            <StatusBadge tone={STATE_TONES.task[task.state]}>
              {say(WORK_WORDS.taskState[task.state], locale)}
            </StatusBadge>
            {waits.length > 0 && (
              <span className={styles.soft}>
                {say(WORK_WORDS.feed.waitsFor, locale)}: {waits.join(", ")}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The items, each with its state and tasks, then the job's own tasks. */
function JobItems({ locale, items, tasks, taskTypes, audience }: Omit<JobViewProperties, "job">) {
  const staff = audience === "staff";
  const list = use(items);
  const all = use(tasks);
  const jobTasks = staff ? all.filter((task) => task.itemId === null) : [];
  return (
    <>
      <section className={styles.section}>
        <h2 className={styles.heading}>{say(WORK_WORDS.job.items, locale)}</h2>
        {list.length === 0 ? (
          <EmptyState
            title={say(WORK_WORDS.job.noItems, locale)}
            description={say(WORK_WORDS.job.noItemsText, locale)}
          />
        ) : (
          list.map((item) => {
            const own = all.filter((task) => task.itemId === item.id);
            const state = readItemState({
              canceled: item.canceled,
              pendingChange: item.pendingChange,
              taskStates: own.map((task) => task.state),
            });
            return (
              <article key={item.id} className={styles.item} aria-labelledby={`item-${item.id}`}>
                <Card>
                  <div className={styles.body}>
                    <h3 id={`item-${item.id}`} className={styles.name}>
                      {item.description}
                    </h3>
                    <div className={styles.badges}>
                      <span className={styles.soft}>{writeQuantity(item.quantity, item.unit, locale)}</span>
                      <StatusBadge tone={STATE_TONES.item[state]}>
                        {say(WORK_WORDS.itemState[state], locale)}
                      </StatusBadge>
                    </div>
                    {staff && <TaskList locale={locale} tasks={own} all={all} taskTypes={taskTypes} />}
                  </div>
                </Card>
              </article>
            );
          })
        )}
      </section>
      {jobTasks.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.heading}>{say(WORK_WORDS.job.jobTasks, locale)}</h2>
          <Card>
            <TaskList locale={locale} tasks={jobTasks} all={all} taskTypes={taskTypes} />
          </Card>
        </section>
      )}
    </>
  );
}

/**
 * A job's page: its number, title, state, dates and how many tasks are done; its items, each with its
 * quantity, state (`readItemState`) and tasks (each with its state and the tasks it waits for); then the job's own
 * tasks (for the staff; the client, `audience="client"`, sees the items' states without the tasks). Each part reads its own data inside its own `Suspense`, showing its card with a skeleton meanwhile.
 *
 * @example
 * <JobView locale="en" job={readJob(database, jobId, options)} items={listItems(…)} tasks={listTasks(…)} taskTypes={names} />
 */
export function JobView({ locale, job, items, tasks, taskTypes, audience = "staff" }: JobViewProperties) {
  const loading = say(WORK_WORDS.common.loading, locale);
  return (
    <div className={styles.job}>
      <Suspense
        fallback={
          <Card>
            <Skeleton label={loading} shape="lines" lines={3} />
          </Card>
        }
      >
        <JobHeader locale={locale} job={job} tasks={tasks} />
      </Suspense>
      <Suspense
        fallback={
          <section className={styles.section}>
            <h2 className={styles.heading}>{say(WORK_WORDS.job.items, locale)}</h2>
            <Skeleton label={loading} shape="cards" rows={2} />
          </section>
        }
      >
        <JobItems locale={locale} items={items} tasks={tasks} taskTypes={taskTypes} audience={audience} />
      </Suspense>
    </div>
  );
}
