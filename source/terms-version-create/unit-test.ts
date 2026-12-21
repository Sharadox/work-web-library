import { afterAll, beforeAll, expect, test } from "vitest";
import { createTermsVersion } from "@sharadox/work-web-library/terms-version-create";
import { listTermsVersions } from "@sharadox/work-web-library/terms-version-list";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const sha256 = "a".repeat(64);

test("records a terms version per language and lists them, oldest first", async () => {
  const fileId = crypto.randomUUID();
  const english = await createTermsVersion(memory.database, {
    identifier: "2027-01",
    localeIdentifier: "en",
    sha256,
    fileId,
  });
  const portuguese = await createTermsVersion(memory.database, {
    identifier: "2027-01",
    localeIdentifier: "pt",
    sha256: "b".repeat(64),
    fileId,
  });
  const versions = await listTermsVersions(memory.database);
  expect(versions.map(({ id }) => id)).toEqual([english, portuguese]);
  expect(versions[0]).toEqual({
    id: english,
    identifier: "2027-01",
    localeIdentifier: "en",
    sha256,
    fileId,
    createdAt: expect.any(Date),
  });
  expect(await listTermsVersions(memory.database, { localeIdentifier: "pt" })).toHaveLength(1);
});

test("refuses a version taken in that language, or one written wrongly", async () => {
  const version = { identifier: "2027-02", localeIdentifier: "en", sha256, fileId: crypto.randomUUID() };
  await createTermsVersion(memory.database, version);
  await expect(createTermsVersion(memory.database, version)).rejects.toMatchObject({ reason: "terms-version-taken" });
  await expect(createTermsVersion(memory.database, { ...version, identifier: "Two" })).rejects.toMatchObject({
    reason: "terms-version-invalid",
  });
  await expect(createTermsVersion(memory.database, { ...version, sha256: "x" })).rejects.toMatchObject({
    reason: "terms-version-invalid",
  });
  await expect(createTermsVersion(memory.database, { ...version, localeIdentifier: "EN" })).rejects.toMatchObject({
    reason: "terms-version-invalid",
  });
  await expect(createTermsVersion(memory.database, { ...version, fileId: "not-a-uuid" })).rejects.toMatchObject({
    code: "22P02",
  });
});
