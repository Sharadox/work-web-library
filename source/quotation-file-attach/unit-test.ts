import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { createTestQuotation } from "@sharadox/work-web-library/test-quotation";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

const options = { ...EXAMPLE_WORK_OPTIONS, now: () => new Date("2027-01-04T10:00:00Z") };
const stateOf = async (quotationId: string) => (await findQuotation(memory.database, quotationId)).state;
import { attachQuotationFile } from "@sharadox/work-web-library/quotation-file-attach";

test("attaches the PDF to a draft, once, with a well-formed SHA-256", async () => {
  const { quotationId } = await createTestQuotation(memory.database, options, { file: false });
  const fileId = randomUUID();
  const sha256 = "c".repeat(64);
  await expect(
    attachQuotationFile(memory.database, { quotationId, fileId, sha256: "not a hash" }),
  ).rejects.toMatchObject({ reason: "file-invalid", detail: { databaseErrorCode: "23514" } });
  await attachQuotationFile(memory.database, { quotationId, fileId, sha256 });
  expect(
    await memory.database
      .selectFrom("quotation_file")
      .select(["file_id", "sha_256"])
      .where("quotation_id", "=", quotationId)
      .executeTakeFirst(),
  ).toEqual({ file_id: fileId, sha_256: sha256 });
  await expect(attachQuotationFile(memory.database, { quotationId, fileId, sha256 })).rejects.toMatchObject({
    reason: "quotation-file-attached",
  });
});

test("refuses a quotation that isn't a draft or isn't there", async () => {
  const sent = await createTestQuotation(memory.database, options, { file: false, sent: true });
  const input = { fileId: randomUUID(), sha256: "c".repeat(64) };
  await expect(attachQuotationFile(memory.database, { quotationId: sent.quotationId, ...input })).rejects.toMatchObject(
    { reason: "quotation-not-draft" },
  );
  await expect(attachQuotationFile(memory.database, { quotationId: randomUUID(), ...input })).rejects.toMatchObject({
    reason: "quotation-missing",
  });
  expect(await stateOf(sent.quotationId)).toBe("sent");
});
