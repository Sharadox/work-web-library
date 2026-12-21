import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("gives Roles performing task types, and actors the audit columns name", async () => {
  const roleId = await memory.createRole();
  const actorId = await memory.createActor();
  const row = await memory.database.transaction().execute(async (transaction) => {
    await sql`select set_config('platform.actor', ${actorId}, true)`.execute(transaction);
    const { id } = await transaction
      .insertInto("task_type")
      .values({ identifier: "upholstery" })
      .returning("id")
      .executeTakeFirstOrThrow();
    return transaction
      .insertInto("task_type_role")
      .values({ task_type_id: id, role_id: roleId })
      .returning(["role_id", "created_by"])
      .executeTakeFirstOrThrow();
  });
  expect(row).toEqual({ role_id: roleId, created_by: actorId });
});
