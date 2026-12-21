import { expect, test } from "vitest";
import { APPROVAL_KIND_TABLES, APPROVAL_KINDS } from "@sharadox/work-web-library/approval";

test("every kind has its table", () => {
  expect(APPROVAL_KINDS.map((kind) => APPROVAL_KIND_TABLES[kind])).toEqual([
    "approval_material",
    "approval_sample",
    "approval_design",
    "approval_change_order",
  ]);
});
