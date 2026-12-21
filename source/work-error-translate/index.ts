import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";

/**
 * Runs `work`, turning the database errors it expects (by SQLSTATE code: `23505` a unique key, `23514` a check or a
 * trigger's refusal…) into a `WorkRefusal` with the reason given and `databaseErrorCode` in its detail; every other
 * error is passed on as it is.
 *
 * @example
 * await translateDatabaseErrors(() => insertQuotation(transaction), { "23505": "quotation-number-taken" });
 */
export async function translateDatabaseErrors<Result>(
  work: () => Promise<Result>,
  reasons: Readonly<Record<string, string>>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    const code = databaseErrorCode(error);
    const reason = code === undefined ? undefined : reasons[code];
    if (reason) throw new WorkRefusal(reason, { databaseErrorCode: code! });
    throw error;
  }
}
