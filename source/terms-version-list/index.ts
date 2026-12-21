import type { Kysely } from "kysely";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { TermsVersion } from "@sharadox/work-web-library/terms-version-create/type";

/**
 * Every recorded terms version, oldest first, or only those of one language.
 *
 * @example
 * const versions = await listTermsVersions(database, { localeIdentifier: "pt" });
 * const current = versions.at(-1);
 */
export async function listTermsVersions(
  database: Kysely<WorkDatabase>,
  { localeIdentifier }: { localeIdentifier?: string } = {},
): Promise<TermsVersion[]> {
  let query = database
    .selectFrom("terms_version")
    .select(["id", "identifier", "locale_identifier", "sha_256", "file_id", "created_at"])
    .orderBy("created_at")
    .orderBy("id");
  if (localeIdentifier !== undefined) query = query.where("locale_identifier", "=", localeIdentifier);
  const rows = await query.execute();
  return rows.map((row) => ({
    id: row.id,
    identifier: row.identifier,
    localeIdentifier: row.locale_identifier,
    sha256: row.sha_256,
    fileId: row.file_id,
    createdAt: row.created_at,
  }));
}
