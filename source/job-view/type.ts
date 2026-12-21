import type { Item } from "@sharadox/work-web-library/item-select/type";
import type { Job } from "@sharadox/work-web-library/job-select/type";
import type { TaskSummary } from "@sharadox/work-web-library/task/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

export interface JobViewProperties {
  locale: WorkLocale;
  /** The job, on its way (`readJob`, or the `job-read` operation). */
  job: Promise<Job>;
  /** Its items in their order, on their way (`listItems`). */
  items: Promise<Item[]>;
  /** Its tasks, on their way (`listTasks(database, { jobId })`). */
  tasks: Promise<TaskSummary[]>;
  /** Each task type's name ("Sewing"), by id. */
  taskTypes: Readonly<Record<string, string>>;
  /**
   * Who looks: "staff" (the default) sees every item's tasks and the job's own; "client" sees the job's state, dates
   * and progress and each item's state, without the tasks.
   */
  audience?: "staff" | "client";
}
