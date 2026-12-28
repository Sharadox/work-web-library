import type { Kysely } from "kysely";
import type { z } from "zod";
import type { OperationContext } from "@sharadox/work-web-library/operation-context/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** The four ways of an Action in the account system. */
export type WorkOperationWay = "create" | "read" | "write" | "delete";

/**
 * One operation an API (and an agent) can call, declared once: its name (`<object>-<verb>`, served at
 * `/api/<object>/<verb>`), the way of the Action it needs (the application picks the Action: `job`, `quotation`,
 * `item`, `task`, `assigned-task`, `priority`, `price`, `approval`, `time-entry`, `staff`, `configuration`, or a
 * client's `own-work`), what it does, its input and output schemas, and what runs it with the parsed input and the
 * trusted context.
 *
 * **Who calls is never input.** `input` is what an agent or a browser sends, so it never names the caller: an
 * operation acting for the caller (their feed, "Put First", their timer) or keeping a proof of them (an acceptance,
 * an approval) reads the Account, Roles, person, address and browser from `context`, which the application fills
 * from the session and the request (`createOperationContext`), and refuses `caller-missing` when they are unknown.
 */
export interface WorkOperation<Input extends z.ZodType = z.ZodType, Output extends z.ZodType = z.ZodType> {
  name: string;
  way: WorkOperationWay;
  description: string;
  input: Input;
  output: Output;
  run: (database: Kysely<WorkDatabase>, input: z.infer<Input>, context: OperationContext) => Promise<z.infer<Output>>;
}
