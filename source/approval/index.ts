import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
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

/**
 * A text a person typed, trimmed, checked to hold 1 to `maximum` characters; refuses `reason` otherwise.
 *
 * @example
 * normalizeTypedText("  Fabric  ", 200, "approval-title-invalid"); // "Fabric"
 */
export function normalizeTypedText(text: string, maximum: number, reason: string): string {
  const trimmed = text.trim();
  if (trimmed.length < 1 || trimmed.length > maximum) throw new WorkRefusal(reason);
  return trimmed;
}
