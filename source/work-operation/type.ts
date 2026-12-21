import type { Kysely } from "kysely";
import type { z } from "zod";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** The four ways of an Action in the account system. */
export type WorkOperationWay = "create" | "read" | "write" | "delete";

/**
 * One operation an API (and an agent) can call, declared once: its name (`<object>-<verb>`, served at
 * `/api/<object>/<verb>`), the way of the Action it needs (the application picks the Action: `job`, `quotation`,
 * `item`, `task`, `assigned-task`, `priority`, `price`, `approval`, `time-entry`, `staff`, `configuration`, or a
 * client's `own-work`), what it does, its input and output schemas, and what runs it with the parsed input.
 */
export interface WorkOperation<Input extends z.ZodType = z.ZodType, Output extends z.ZodType = z.ZodType> {
  name: string;
  way: WorkOperationWay;
  description: string;
  input: Input;
  output: Output;
  run: (database: Kysely<WorkDatabase>, input: z.infer<Input>) => Promise<z.infer<Output>>;
}
