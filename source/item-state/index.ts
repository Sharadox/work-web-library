import type { ItemFacts, ItemState } from "@sharadox/work-web-library/item-state/type";

/** Every item state, in the order its rule is tried. */
export const ITEM_STATES = ["canceled", "pending-change", "done", "blocked", "in-progress", "waiting"] as const;

/**
 * An item's state from its facts and its tasks' states, the first rule that holds: canceled; pending change; done
 * (every task finished, canceled ones aside, and at least one finished); blocked (some task blocked, none ready or
 * started); in progress (a task started, or one finished while others are still open); otherwise waiting.
 *
 * @example
 * readItemState({ canceled: false, pendingChange: false, taskStates: ["finished", "canceled"] }); // "done"
 */
export function readItemState({ canceled, pendingChange, taskStates }: ItemFacts): ItemState {
  if (canceled) return "canceled";
  if (pendingChange) return "pending-change";
  const has = (state: (typeof taskStates)[number]) => taskStates.includes(state);
  const open = taskStates.filter((state) => state !== "finished" && state !== "canceled");
  if (open.length === 0 && has("finished")) return "done";
  if (has("blocked") && !has("ready") && !has("started")) return "blocked";
  if (has("started") || (has("finished") && open.length > 0)) return "in-progress";
  return "waiting";
}
