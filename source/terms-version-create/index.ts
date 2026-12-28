import type { Kysely } from "kysely";
import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { TermsVersionInput } from "@sharadox/work-web-library/terms-version-create/type";

/**
 * Records a version of the quotation terms in one language (its PDF is a file-web-library file, named by id, and its
 * SHA-256), returning its id. A version never changes: a new text is a new version. Refuses `terms-version-taken`
 * when the identifier is already used in that language, and `terms-version-invalid` for an identifier that isn't
 * kebab-case, a locale like `pt` or `pt-pt`, or a SHA-256 that isn't 64 lowercase hexadecimal characters.
 *
 * @example
 * const termsVersionId = await createTermsVersion(database, { identifier: "2027-01", localeIdentifier: "pt", sha256, fileId });
 */
export async function createTermsVersion(
  database: Kysely<WorkDatabase>,
  { identifier, localeIdentifier, sha256, fileId }: TermsVersionInput,
): Promise<string> {
  try {
    const { id } = await database
      .insertInto("terms_version")
      .values({ identifier, locale_identifier: localeIdentifier, sha_256: sha256, file_id: fileId })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  } catch (error) {
    const code = databaseErrorCode(error);
    if (code === "23505") throw new WorkRefusal("terms-version-taken", { identifier, localeIdentifier });
    if (code === "23514") throw new WorkRefusal("terms-version-invalid");
    throw error;
  }
}
