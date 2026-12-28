import type { ApprovalKind } from "@sharadox/work-web-library/approval/type";

/** Every approval kind. */
export const APPROVAL_KINDS = [
  "material",
  "sample",
  "design",
  "change-order",
] as const satisfies readonly ApprovalKind[];

/** Each kind's table. */
export const APPROVAL_KIND_TABLES = {
  material: "approval_material",
  sample: "approval_sample",
  design: "approval_design",
  "change-order": "approval_change_order",
} as const satisfies Record<ApprovalKind, string>;

/** The longest rejection comment. */
export const APPROVAL_COMMENT_MAXIMUM_LENGTH = 2000;
