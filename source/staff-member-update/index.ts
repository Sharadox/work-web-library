import type { Kysely } from "kysely";
import { normalizeStaffMemberName } from "@sharadox/work-web-library/staff-member";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Renames a staff member (the platform does it whenever a linked Account's Name changes). Throws
 * `WorkRefusal("staff-member-name-invalid")` or `"staff-member-missing"`.
 *
 * @example
 * await updateStaffMember(database, { staffMemberId, name: "Rosa Silva" });
 */
export async function updateStaffMember(
  database: Kysely<WorkDatabase>,
  { staffMemberId, name }: { staffMemberId: string; name: string },
): Promise<void> {
  const normalized = normalizeStaffMemberName(name);
  const result = await database
    .updateTable("staff_member")
    .set({ name: normalized })
    .where("id", "=", staffMemberId)
    .executeTakeFirst();
  if (result.numUpdatedRows === 0n) throw new WorkRefusal("staff-member-missing");
}
