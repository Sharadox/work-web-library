import type { ScreenAnswer } from "@sharadox/interface-web-library/screen-action/type";
import type { ReactNode } from "react";
import type { Feed, FeedTask } from "@sharadox/work-web-library/feed-order/type";
import type { TimeEntry } from "@sharadox/work-web-library/time-entry/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

/** What the feed's cards are called: each task type's and item's words, by id. */
export interface FeedNames {
  /** Each task type's name ("Sewing"), by id. */
  taskTypes: Readonly<Record<string, string>>;
  /** Each item's description ("Living room, left window"), by id. */
  items: Readonly<Record<string, string>>;
}

export interface FeedViewProperties {
  locale: WorkLocale;
  /** The person's feed, on its way (`readFeed`, or the `feed-read` operation). */
  feed: Promise<Feed>;
  names: FeedNames;
  /** The person's running time entry, on its way (`time-entry-running-read`); without it, no timer. */
  timer?: Promise<TimeEntry | null>;
  /** A task's materials (what it needs, arrived or not, and where), drawn under its details; without it, none. */
  renderMaterials?: (task: FeedTask) => ReactNode;
  /** Where a job's page is: its id is added after (`/en/job/`). */
  jobHref?: string;
  /** Server actions around the task functions, each answering null once done or a refusal. */
  onStart: (taskId: string) => Promise<ScreenAnswer>;
  onFinish: (taskId: string) => Promise<ScreenAnswer>;
  onHold: (taskId: string, reason: string) => Promise<ScreenAnswer>;
  onResume: (taskId: string) => Promise<ScreenAnswer>;
  /** Puts a task at the top of the feed (`priority:write`); without it, More has no Put First. */
  onPutFirst?: (taskId: string) => Promise<ScreenAnswer>;
  /** Adds a note to a task (`task-note-add`); without it, More has no Add Note. */
  onNoteAdd?: (taskId: string, text: string) => Promise<ScreenAnswer>;
  /** Starts the person's timer on a task (`time-entry-start`). */
  onTimerStart?: (taskId: string) => Promise<ScreenAnswer>;
  /** Stops the person's running timer (`time-entry-stop`). */
  onTimerStop?: () => Promise<ScreenAnswer>;
}
