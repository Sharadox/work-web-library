import { afterAll, beforeAll, expect, test } from "vitest";
import { createStaffMember } from "@sharadox/work-web-library/staff-member-create";
import { listStaffMembers } from "@sharadox/work-web-library/staff-member-list";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("lists every staff member in alphabetical order, case aside", async () => {
  await createStaffMember(memory.database, { name: "rui" });
  await createStaffMember(memory.database, { name: "Ana", accountId: await memory.createAccount() });
  await createStaffMember(memory.database, { name: "Rosa" });
  expect((await listStaffMembers(memory.database)).map(({ name }) => name)).toEqual(["Ana", "Rosa", "rui"]);
});
