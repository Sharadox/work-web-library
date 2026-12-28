import type { z } from "zod";
import type { WorkOperation } from "@sharadox/work-web-library/work-operation/type";

/**
 * Declares one operation, keeping its input and output types.
 *
 * @example
 * const read = declareOperation({ name: "job-read", way: "read", description: "…", input, output, run });
 */
export function declareOperation<Input extends z.ZodType, Output extends z.ZodType>(
  declared: WorkOperation<Input, Output>,
): WorkOperation<Input, Output> {
  return declared;
}
