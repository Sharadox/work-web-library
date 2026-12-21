import { expect, test } from "vitest";
import { APPROVAL_KIND_TABLES, APPROVAL_KINDS, normalizeTypedText } from "@sharadox/work-web-library/approval";

test("every kind has its table", () => {
  expect(APPROVAL_KINDS.map((kind) => APPROVAL_KIND_TABLES[kind])).toEqual([
    "approval_material",
    "approval_sample",
    "approval_design",
    "approval_change_order",
  ]);
});

test("typed texts are trimmed and kept within their length", () => {
  expect(normalizeTypedText("  Fabric  ", 200, "approval-title-invalid")).toBe("Fabric");
  expect(() => normalizeTypedText("   ", 200, "approval-title-invalid")).toThrow("approval-title-invalid");
  expect(() => normalizeTypedText("abc", 2, "approval-title-invalid")).toThrow("approval-title-invalid");
});
