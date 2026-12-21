import { createHash, randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Makes a terms version (its file an id only), for the quotation tests: its id and its SHA-256.
 *
 * @example
 * const { termsVersionId, sha256 } = await createTestTermsVersion(memory.database);
 */
export async function createTestTermsVersion(
  database: Kysely<WorkDatabase>,
): Promise<{ termsVersionId: string; sha256: string }> {
  const sha256 = createHash("sha256").update(randomUUID()).digest("hex");
  const { id } = await database
    .insertInto("terms_version")
    .values({
      identifier: `terms-${sha256.slice(0, 8)}`,
      locale_identifier: "pt",
      sha_256: sha256,
      file_id: randomUUID(),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { termsVersionId: id, sha256 };
}
