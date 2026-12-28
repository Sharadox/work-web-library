import type { TaskTarget } from "@sharadox/work-web-library/task/type";

/** A task added by hand to an item or to the job. */
export type TaskCreateInput = TaskTarget & {
  taskTypeId: string;
  /** Its position among its item's or job's tasks; after the last one when absent. */
  position?: number;
  /** A first note. */
  note?: string;
};
