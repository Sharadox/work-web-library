/** What a blocked task waits for. */
export type BlockerKind = "dependency" | "material" | "approval" | "payment" | "appointment";

/** One reason a task can't be done yet, shown to staff and to the client with what it waits for. */
export interface Blocker {
  kind: BlockerKind;
  /** What it waits for (the required task, the supplier order line, the approval, the payment request…), if any. */
  subjectId: string | null;
  /** When it is expected to stop blocking (`yyyy-mm-dd`, a material's expected arrival), if known. */
  expectedOn: string | null;
}

/** A task's state, computed from its facts. */
export type TaskState = "canceled" | "finished" | "on-hold" | "started" | "blocked" | "scheduled" | "ready";

/** The states of an open task: one that is neither finished nor canceled. */
export type OpenTaskState = Exclude<TaskState, "canceled" | "finished">;

/** The facts a task's state is read from. */
export interface TaskFacts {
  /** `task_canceled` exists. */
  canceled: boolean;
  /** `task_finished` exists. */
  finished: boolean;
  /** `task_hold` exists. */
  onHold: boolean;
  /** `task_started` exists. */
  started: boolean;
  /** Every blocker that holds now. */
  blockers: readonly Blocker[];
  /** The task's available date (`availableDate`), `yyyy-mm-dd`, or null when nothing delays it. */
  availableOn: string | null;
  /** Today in the company's time zone, `yyyy-mm-dd`. */
  today: string;
}
