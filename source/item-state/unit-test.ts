import { expect, test } from "vitest";
import { ITEM_STATES, readItemState } from "@sharadox/work-web-library/item-state";

const item = (taskStates: Parameters<typeof readItemState>[0]["taskStates"]) => ({
  canceled: false,
  pendingChange: false,
  taskStates,
});

test("a canceled item, then one pending a change order, whatever its tasks", () => {
  expect(readItemState({ ...item(["started"]), canceled: true, pendingChange: true })).toBe("canceled");
  expect(readItemState({ ...item(["started"]), pendingChange: true })).toBe("pending-change");
});

test("done when every task counted is finished, canceled ones aside, and at least one is", () => {
  expect(readItemState(item(["finished", "finished"]))).toBe("done");
  expect(readItemState(item(["finished", "canceled"]))).toBe("done");
  expect(readItemState(item(["canceled"]))).toBe("waiting");
  expect(readItemState(item([]))).toBe("waiting");
});

test("blocked while some open task is blocked and none is ready or started", () => {
  expect(readItemState(item(["blocked", "scheduled", "finished"]))).toBe("blocked");
  expect(readItemState(item(["blocked", "on-hold"]))).toBe("blocked");
  expect(readItemState(item(["blocked", "ready"]))).toBe("waiting");
  expect(readItemState(item(["blocked", "started"]))).toBe("in-progress");
});

test("in progress once work began (a task started, or one finished with others open); otherwise waiting", () => {
  expect(readItemState(item(["started", "ready"]))).toBe("in-progress");
  expect(readItemState(item(["finished", "ready"]))).toBe("in-progress");
  expect(readItemState(item(["ready", "scheduled", "on-hold"]))).toBe("waiting");
  expect(ITEM_STATES).toHaveLength(6);
});
