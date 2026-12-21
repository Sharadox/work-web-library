import { expect, test } from "vitest";
import { isWorkRefusal, WorkRefusal } from "@sharadox/work-web-library/work-refusal";

test("a refusal carries its reason and detail, and is told apart from a crash", () => {
  const refusal = new WorkRefusal("task-not-ready", { state: "blocked" });
  expect(refusal).toMatchObject({ name: "WorkRefusal", message: "task-not-ready", reason: "task-not-ready" });
  expect(refusal.detail).toEqual({ state: "blocked" });
  expect(new WorkRefusal("job-missing").detail).toEqual({});
  expect(isWorkRefusal(refusal)).toBe(true);
  expect(isWorkRefusal(new Error("task-not-ready"))).toBe(false);
});
