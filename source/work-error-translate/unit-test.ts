import { expect, test } from "vitest";
import { translateDatabaseErrors } from "@sharadox/work-web-library/work-error-translate";

/** An error shaped like the driver's, with a SQLSTATE code. */
const databaseError = (code: string) => Object.assign(new Error("database"), { code });

test("answers what the work answers", async () => {
  expect(await translateDatabaseErrors(() => Promise.resolve(7), { "23505": "taken" })).toBe(7);
});

test("turns an expected database error into a refusal, naming its code, and passes the rest on", async () => {
  await expect(
    translateDatabaseErrors(() => Promise.reject(databaseError("23505")), { "23505": "quotation-number-taken" }),
  ).rejects.toMatchObject({
    name: "WorkRefusal",
    reason: "quotation-number-taken",
    detail: { databaseErrorCode: "23505" },
  });
  const other = databaseError("23503");
  await expect(translateDatabaseErrors(() => Promise.reject(other), { "23505": "taken" })).rejects.toBe(other);
  const crash = new Error("crash");
  await expect(translateDatabaseErrors(() => Promise.reject(crash), { "23505": "taken" })).rejects.toBe(crash);
});
