import type { TaskState } from "@sharadox/work-web-library/task-state/type";

/** An item's state, computed from its facts and its tasks' states. */
export type ItemState = "canceled" | "pending-change" | "done" | "blocked" | "in-progress" | "waiting";

/** The facts an item's state is read from. */
export interface ItemFacts {
  /** `item_canceled`. */
  canceled: boolean;
  /** `item_pending_change`: added by a change order not yet approved. */
  pendingChange: boolean;
  /** The states of the item's tasks. */
  taskStates: readonly TaskState[];
}
