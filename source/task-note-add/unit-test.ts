import { addTaskNote } from "@sharadox/work-web-library/task-note-add";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import {
  createTestSofaJob,
  seedTaskConfiguration,
  type TaskConfiguration,
} from "@sharadox/work-web-library/test-fixture/task";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
let configuration: TaskConfiguration;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
  configuration = await seedTaskConfiguration(memory);
});
afterAll(() => memory.close());

const MISSING = "01900000-0000-7000-8000-000000000000";

test("adds a trimmed note to a task, and refuses an empty one or a missing task", async () => {
  const { database } = memory;
  const { cuttingId } = await createTestSofaJob(database, configuration);
  const noteId = await addTaskNote(database, { taskId: cuttingId, text: " Cut on the bias. " });
  const notes = await database
    .selectFrom("task_note")
    .select(["id", "text"])
    .where("task_id", "=", cuttingId)
    .execute();
  expect(notes).toEqual([{ id: noteId, text: "Cut on the bias." }]);
  await expect(addTaskNote(database, { taskId: cuttingId, text: "" })).rejects.toThrow("note-invalid");
  await expect(addTaskNote(database, { taskId: MISSING, text: "Hello." })).rejects.toThrow("task-missing");
  await expect(addTaskNote(database, { taskId: "not an id", text: "Hello." })).rejects.toThrow("invalid input syntax");
});
