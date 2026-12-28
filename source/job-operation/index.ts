import { z } from "zod";
import { isCursor } from "@sharadox/interface-web-library/page";
import { createDiscount } from "@sharadox/work-web-library/discount-create";
import { deleteDiscount } from "@sharadox/work-web-library/discount-delete";
import { updateDiscount } from "@sharadox/work-web-library/discount-update";
import { cancelItem } from "@sharadox/work-web-library/item-cancel";
import { createItem } from "@sharadox/work-web-library/item-create";
import { readItemByLabel } from "@sharadox/work-web-library/item-label-read";
import { listItems } from "@sharadox/work-web-library/item-list";
import { resetItemPrice } from "@sharadox/work-web-library/item-price-reset";
import { setItemPrice } from "@sharadox/work-web-library/item-price-set";
import { readItem } from "@sharadox/work-web-library/item-read";
import { updateItem } from "@sharadox/work-web-library/item-update";
import { cancelJob } from "@sharadox/work-web-library/job-cancel";
import { createJob } from "@sharadox/work-web-library/job-create";
import { setJobDeadline } from "@sharadox/work-web-library/job-deadline-set";
import { deleteJob } from "@sharadox/work-web-library/job-delete";
import { setJobFinishEstimate } from "@sharadox/work-web-library/job-finish-estimate-set";
import { listJobs } from "@sharadox/work-web-library/job-list";
import { addJobNote } from "@sharadox/work-web-library/job-note-add";
import { deleteJobNote } from "@sharadox/work-web-library/job-note-delete";
import { setJobPriority } from "@sharadox/work-web-library/job-priority-set";
import { readJob } from "@sharadox/work-web-library/job-read";
import { setJobStart } from "@sharadox/work-web-library/job-start-set";
import { JOB_STATES } from "@sharadox/work-web-library/job-state";
import { updateJob } from "@sharadox/work-web-library/job-update";
import {
  DESCRIPTION_MAXIMUM_LENGTH,
  NOTE_MAXIMUM_LENGTH,
  REASON_MAXIMUM_LENGTH,
  TITLE_MAXIMUM_LENGTH,
} from "@sharadox/work-web-library/work";
import { readWorkConfiguration } from "@sharadox/work-web-library/work-configuration-read";
import { writeWorkConfiguration } from "@sharadox/work-web-library/work-configuration-write";
import { declareOperation } from "@sharadox/work-web-library/work-operation";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { JobOperationOptions } from "@sharadox/work-web-library/job-operation/type";

const id = z.uuid();
const text = (maximum: number) => z.string().max(maximum * 2);
const date = z.string().max(10);
const money = z.object({ amount: z.number().int(), currency: z.string().length(3) });
const state = z.enum(JOB_STATES);
const identifier = z.string().max(100);
const identifiers = z.array(identifier).max(100);

const discount = z.object({
  id,
  description: z.string(),
  basisPoints: z.number().int().nullable(),
  amount: money.nullable(),
});
const summary = z.object({
  id,
  number: z.string(),
  title: z.string(),
  clientPartyId: id,
  state,
  priority: z.number().int().nullable(),
  startOn: z.string().nullable(),
  deadlineOn: z.string().nullable(),
  finishEstimateOn: z.string().nullable(),
  createdAt: z.date(),
});
const job = summary.extend({
  addressId: id.nullable(),
  canceledReason: z.string().nullable(),
  notes: z.array(z.object({ id, text: z.string(), createdAt: z.date(), createdBy: id.nullable() })),
  discounts: z.array(discount),
  counts: z.object({
    items: z.number().int(),
    tasks: z.number().int(),
    openTasks: z.number().int(),
    quotations: z.number().int(),
  }),
});
const item = z.object({
  id,
  jobId: id,
  itemType: z.string(),
  position: z.number().int(),
  description: z.string(),
  quantity: z.number(),
  unit: z.enum(["unit", "meter", "square-meter"]),
  unitPrice: money.nullable(),
  taxRate: z.object({ identifier: z.string(), basisPoints: z.number().int() }).nullable(),
  priceManual: z.boolean(),
  canceled: z.boolean(),
  pendingChange: z.boolean(),
  labelCode: z.string().nullable(),
  discounts: z.array(discount),
});
const configurationSections = {
  taxRates: z.array(z.object({ identifier, basisPoints: z.number().int() })).max(100),
  taskTypes: z
    .array(
      z.object({
        identifier,
        roles: identifiers,
        durationMinutes: z.number().int().optional(),
        visit: z.boolean().optional(),
        beforeAcceptance: z.boolean().optional(),
        labor: z.boolean().optional(),
        gate: z.literal("delivery").optional(),
      }),
    )
    .max(200),
  itemTypes: z
    .array(
      z.object({
        identifier,
        basePrice: money.optional(),
        unit: z.enum(["unit", "meter", "square-meter"]).optional(),
        taxRate: identifier.optional(),
        withdrawal: z.enum(["excluded-personalized", "service", "standard"]),
        tasks: z.array(z.object({ key: identifier, taskType: identifier, after: identifiers.optional() })).max(100),
      }),
    )
    .max(500),
  jobTasks: z
    .array(
      z.object({
        key: identifier,
        taskType: identifier,
        after: z.union([z.literal("items-done"), identifiers]).optional(),
        optional: z.boolean(),
      }),
    )
    .max(100),
};
const configuration = z.object({ ...configurationSections, defaultTaxRate: identifier.optional() });
const done = z.null();

/**
 * The operations on jobs, items, discounts and the work's configuration, each declared once for an application's
 * operation registry (its API routes, server actions, OpenAPI and `llms.txt`): `job-list`, `job-read`, `job-create`,
 * `job-update`, `job-cancel`, `job-delete`, `job-priority-set`, `job-start-set`, `job-deadline-set`,
 * `job-estimate-set`, `job-note-add`, `job-note-delete`, `item-list`, `item-read`, `item-create`, `item-update`,
 * `item-price-set`, `item-price-reset`, `item-cancel`, `item-label-read`, `discount-create`, `discount-update`,
 * `discount-delete`, `configuration-read` and `configuration-update`. Each names the way of the Action it needs (the
 * application picks the Action: `job`, `item`, `price`, `priority`, `configuration`…), parses the input with `input`,
 * and answers a `WorkRefusal` as a refusal (`{ "refused": reason }`). `options` are the company's `WorkOptions`, and
 * `roleIds` names its Roles for `configuration-update` (and `configuration-read`).
 *
 * @example
 * const operations = createJobOperations({ ...options, roleIds });
 * const create = operations["job-create"];
 * const answer = await create.run(database, create.input.parse(body)); // { jobId, number }
 */
export function createJobOperations(options: JobOperationOptions) {
  const { currency, roleIds = {} } = options;
  return {
    "job-list": declareOperation({
      name: "job-list",
      way: "read",
      description:
        "Lists jobs a page at a time, newest first, optionally in one state, of one client, or matching a search of the number and title.",
      input: z.object({
        state: state.optional(),
        clientPartyId: id.optional(),
        search: text(200).optional(),
        cursor: z.string().refine(isCursor, "not a cursor").nullable().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }),
      output: z.object({ items: z.array(summary), nextCursor: z.string().nullable() }),
      run: (database, input) => listJobs(database, input, options),
    }),
    "job-read": declareOperation({
      name: "job-read",
      way: "read",
      description:
        "Reads one job: its number, title, client, state, priority, start, deadline, promised finish, address, notes, job discounts and counts.",
      input: z.object({ jobId: id }),
      output: job,
      run: async (database, { jobId }) => {
        const found = await readJob(database, jobId, options);
        if (!found) throw new WorkRefusal("job-missing", { jobId });
        return found;
      },
    }),
    "job-create": declareOperation({
      name: "job-create",
      way: "create",
      description:
        "Creates a job for a client party with a title, and optionally an address, a first note, a priority, a start and a deadline (yyyy-mm-dd); answers its id and number.",
      input: z.object({
        clientPartyId: id,
        title: text(TITLE_MAXIMUM_LENGTH),
        addressId: id.optional(),
        note: text(NOTE_MAXIMUM_LENGTH).optional(),
        priority: z.number().int().optional(),
        startOn: date.optional(),
        deadlineOn: date.optional(),
      }),
      output: z.object({ jobId: id, number: z.string() }),
      run: (database, input) => createJob(database, input, options),
    }),
    "job-update": declareOperation({
      name: "job-update",
      way: "write",
      description: "Changes a job's title or address (null removes the address); anything left out stays.",
      input: z.object({ jobId: id, title: text(TITLE_MAXIMUM_LENGTH).optional(), addressId: id.nullable().optional() }),
      output: done,
      run: async (database, input) => {
        await updateJob(database, input);
        return null;
      },
    }),
    "job-cancel": declareOperation({
      name: "job-cancel",
      way: "write",
      description:
        "Cancels a job with a reason: its open tasks are canceled, and its open approvals and quotations withdrawn.",
      input: z.object({ jobId: id, reason: text(REASON_MAXIMUM_LENGTH) }),
      output: done,
      run: async (database, input) => {
        await cancelJob(database, input);
        return null;
      },
    }),
    "job-delete": declareOperation({
      name: "job-delete",
      way: "delete",
      description: "Deletes a job that never had a quotation sent, with everything it holds.",
      input: z.object({ jobId: id }),
      output: done,
      run: async (database, { jobId }) => {
        await deleteJob(database, jobId);
        return null;
      },
    }),
    "job-priority-set": declareOperation({
      name: "job-priority-set",
      way: "write",
      description: "Sets a job's priority (higher comes first in every feed), or removes it with null.",
      input: z.object({ jobId: id, priority: z.number().int().nullable() }),
      output: done,
      run: async (database, input) => {
        await setJobPriority(database, input);
        return null;
      },
    }),
    "job-start-set": declareOperation({
      name: "job-start-set",
      way: "write",
      description: "Sets the date a job may start (yyyy-mm-dd), or removes it with null.",
      input: z.object({ jobId: id, startOn: date.nullable() }),
      output: done,
      run: async (database, input) => {
        await setJobStart(database, input);
        return null;
      },
    }),
    "job-deadline-set": declareOperation({
      name: "job-deadline-set",
      way: "write",
      description: "Sets the date a job is due (yyyy-mm-dd), or removes it with null.",
      input: z.object({ jobId: id, deadlineOn: date.nullable() }),
      output: done,
      run: async (database, input) => {
        await setJobDeadline(database, input);
        return null;
      },
    }),
    "job-estimate-set": declareOperation({
      name: "job-estimate-set",
      way: "write",
      description:
        "Sets the finish date promised to the client (yyyy-mm-dd), shown instead of the computed estimate, or removes it with null.",
      input: z.object({ jobId: id, finishOn: date.nullable() }),
      output: done,
      run: async (database, input) => {
        await setJobFinishEstimate(database, input);
        return null;
      },
    }),
    "job-note-add": declareOperation({
      name: "job-note-add",
      way: "write",
      description: "Adds a note to a job.",
      input: z.object({ jobId: id, text: text(NOTE_MAXIMUM_LENGTH) }),
      output: z.object({ noteId: id }),
      run: async (database, input) => ({ noteId: await addJobNote(database, input) }),
    }),
    "job-note-delete": declareOperation({
      name: "job-note-delete",
      way: "write",
      description: "Deletes a note of a job.",
      input: z.object({ jobId: id, noteId: id }),
      output: done,
      run: async (database, input) => {
        await deleteJobNote(database, input);
        return null;
      },
    }),
    "item-list": declareOperation({
      name: "item-list",
      way: "read",
      description:
        "Lists a job's items in order, with their prices, tax rates, labels and discounts (canceled ones marked).",
      input: z.object({ jobId: id }),
      output: z.object({ items: z.array(item) }),
      run: async (database, { jobId }) => ({ items: await listItems(database, jobId, currency) }),
    }),
    "item-read": declareOperation({
      name: "item-read",
      way: "read",
      description: "Reads one item with its price, tax rate, label and discounts.",
      input: z.object({ itemId: id }),
      output: item,
      run: async (database, { itemId }) => {
        const found = await readItem(database, itemId, currency);
        if (!found) throw new WorkRefusal("item-missing", { itemId });
        return found;
      },
    }),
    "item-create": declareOperation({
      name: "item-create",
      way: "create",
      description:
        "Creates an item in a job, of an item type (by identifier), with a description and a quantity in the type's unit; priced from the type's base price. Answers its id and label code.",
      input: z.object({
        jobId: id,
        itemType: identifier,
        description: text(DESCRIPTION_MAXIMUM_LENGTH),
        quantity: z.number(),
      }),
      output: z.object({ itemId: id, labelCode: z.string() }),
      run: (database, input) => createItem(database, input),
    }),
    "item-update": declareOperation({
      name: "item-update",
      way: "write",
      description:
        "Changes an item's description or quantity, before its job's quotation is accepted; anything left out stays.",
      input: z.object({
        itemId: id,
        description: text(DESCRIPTION_MAXIMUM_LENGTH).optional(),
        quantity: z.number().optional(),
      }),
      output: done,
      run: async (database, input) => {
        await updateItem(database, input);
        return null;
      },
    }),
    "item-price-set": declareOperation({
      name: "item-price-set",
      way: "write",
      description:
        "Sets an item's unit price by hand, in minor units (cents); base price changes then leave it until reset.",
      input: z.object({ itemId: id, unitAmount: z.number().int() }),
      output: done,
      run: async (database, input) => {
        await setItemPrice(database, input);
        return null;
      },
    }),
    "item-price-reset": declareOperation({
      name: "item-price-reset",
      way: "write",
      description: "Resets an item's price to its type's base price.",
      input: z.object({ itemId: id }),
      output: done,
      run: async (database, { itemId }) => {
        await resetItemPrice(database, itemId);
        return null;
      },
    }),
    "item-cancel": declareOperation({
      name: "item-cancel",
      way: "write",
      description: "Cancels an item before its job's quotation is accepted (afterwards a change order removes it).",
      input: z.object({ itemId: id }),
      output: done,
      run: async (database, { itemId }) => {
        await cancelItem(database, itemId);
        return null;
      },
    }),
    "item-label-read": declareOperation({
      name: "item-label-read",
      way: "read",
      description: "Reads the item a label's code names, as typed or scanned (case, hyphens and O for 0 aside).",
      input: z.object({ code: z.string().max(40) }),
      output: item,
      run: async (database, { code }) => {
        const found = await readItemByLabel(database, code, currency);
        if (!found) throw new WorkRefusal("item-missing", { code });
        return found;
      },
    }),
    "discount-create": declareOperation({
      name: "discount-create",
      way: "create",
      description:
        "Creates a discount on an item (itemId) or on the whole job (jobId), a percentage in basis points (basisPoints, 1000 = 10%) or an amount in minor units (amount); answers its id.",
      input: z.object({
        itemId: id.optional(),
        jobId: id.optional(),
        description: text(TITLE_MAXIMUM_LENGTH),
        basisPoints: z.number().int().optional(),
        amount: z.number().int().optional(),
      }),
      output: z.object({ discountId: id }),
      run: async (database, input) => ({
        discountId: await createDiscount(database, input as Parameters<typeof createDiscount>[1]),
      }),
    }),
    "discount-update": declareOperation({
      name: "discount-update",
      way: "write",
      description: "Changes a discount's description, or its value (basisPoints or amount, one of them).",
      input: z.object({
        discountId: id,
        description: text(TITLE_MAXIMUM_LENGTH).optional(),
        basisPoints: z.number().int().optional(),
        amount: z.number().int().optional(),
      }),
      output: done,
      run: async (database, input) => {
        await updateDiscount(database, input);
        return null;
      },
    }),
    "discount-delete": declareOperation({
      name: "discount-delete",
      way: "delete",
      description: "Deletes a discount.",
      input: z.object({ discountId: id }),
      output: done,
      run: async (database, { discountId }) => {
        await deleteDiscount(database, discountId);
        return null;
      },
    }),
    "configuration-read": declareOperation({
      name: "configuration-read",
      way: "read",
      description:
        "Reads the work's configuration: tax rates, task types with their Roles, item types with base prices, units, withdrawal cases and task templates, and job-level tasks.",
      input: z.object({}),
      output: configuration,
      run: (database) => readWorkConfiguration(database, { currency, roleIds }),
    }),
    "configuration-update": declareOperation({
      name: "configuration-update",
      way: "write",
      description:
        "Replaces the sections of the work's configuration given (taxRates, taskTypes, itemTypes, jobTasks; the others stay), adding and updating by identifier; what is left out is deleted unless still used, and answered as kept.",
      input: z.object({
        taxRates: configurationSections.taxRates.optional(),
        defaultTaxRate: identifier.optional(),
        taskTypes: configurationSections.taskTypes.optional(),
        itemTypes: configurationSections.itemTypes.optional(),
        jobTasks: configurationSections.jobTasks.optional(),
      }),
      output: z.object({
        kept: z.array(
          z.object({
            table: z.enum(["tax_rate", "task_type", "item_type", "task_template", "job_task_template"]),
            identifier: z.string(),
          }),
        ),
      }),
      run: async (database, sections) => {
        const current = await readWorkConfiguration(database, { currency, roleIds });
        const given = Object.fromEntries(Object.entries(sections).filter(([, value]) => value !== undefined));
        return writeWorkConfiguration(database, { ...current, ...given }, { roleIds });
      },
    }),
  };
}
