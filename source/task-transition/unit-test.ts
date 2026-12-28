import { expect, test } from "vitest";
import { TASK_STATES } from "@sharadox/work-web-library/task-state";
import { checkTaskTransition, TASK_TRANSITIONS } from "@sharadox/work-web-library/task-transition";

test("each transition is allowed from exactly the plan's states", () => {
  expect(TASK_TRANSITIONS).toEqual({
    start: ["ready"],
    finish: ["ready", "started"],
    hold: ["ready", "started", "scheduled", "blocked"],
    resume: ["on-hold"],
    reopen: ["finished"],
    cancel: ["on-hold", "started", "blocked", "scheduled", "ready"],
  });
  for (const [transition, from] of Object.entries(TASK_TRANSITIONS))
    for (const state of TASK_STATES)
      expect(checkTaskTransition(state, transition as keyof typeof TASK_TRANSITIONS) === null).toBe(
        (from as readonly string[]).includes(state),
      );
});

test("a refusal names the state in the way", () => {
  expect(checkTaskTransition("canceled", "reopen")).toBe("task-canceled");
  expect(checkTaskTransition("canceled", "cancel")).toBe("task-canceled");
  expect(checkTaskTransition("finished", "cancel")).toBe("task-finished");
  expect(checkTaskTransition("finished", "start")).toBe("task-finished");
  expect(checkTaskTransition("ready", "reopen")).toBe("task-not-finished");
  expect(checkTaskTransition("started", "resume")).toBe("task-not-on-hold");
  expect(checkTaskTransition("finished", "resume")).toBe("task-finished");
  expect(checkTaskTransition("started", "start")).toBe("task-started");
  expect(checkTaskTransition("blocked", "start")).toBe("task-blocked");
  expect(checkTaskTransition("scheduled", "finish")).toBe("task-scheduled");
  expect(checkTaskTransition("on-hold", "hold")).toBe("task-on-hold");
  expect(checkTaskTransition("on-hold", "start")).toBe("task-on-hold");
});
