import { sql, type Kysely } from "kysely";
import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { copyBasePrice } from "@sharadox/work-web-library/item-base-price-copy";
import { IDENTIFIER_PATTERN, checkAmount } from "@sharadox/work-web-library/value-check";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type {
  ItemUnit,
  ItemWithdrawal,
  KeptRow,
  WorkConfiguration,
  WorkConfigurationWriteOptions,
  WorkConfigurationWritten,
} from "@sharadox/work-web-library/work-configuration-write/type";

/** Each unit's presence table. */
export const UNIT_TABLES = {
  unit: "item_type_unit_piece",
  meter: "item_type_unit_meter",
  "square-meter": "item_type_unit_square_meter",
} as const satisfies Record<ItemUnit, string>;

/** Each withdrawal case's presence table. */
export const WITHDRAWAL_TABLES = {
  "excluded-personalized": "item_type_withdrawal_excluded",
  service: "item_type_withdrawal_service",
  standard: "item_type_withdrawal_standard",
} as const satisfies Record<ItemWithdrawal, string>;

/** The task types' presence tables holding only the mark, and the field each comes from. */
export const TASK_TYPE_MARKS = {
  visit: "task_type_visit",
  beforeAcceptance: "task_type_before_acceptance",
  labor: "task_type_labor",
} as const;

type Database = Kysely<WorkDatabase>;

/** Refuses an identifier that isn't kebab-case, or one given twice in the same list. */
function checkIdentifiers(identifiers: readonly string[]): void {
  const seen = new Set<string>();
  for (const identifier of identifiers) {
    if (!IDENTIFIER_PATTERN.test(identifier)) throw new WorkRefusal("identifier-invalid", { identifier });
    if (seen.has(identifier)) throw new WorkRefusal("identifier-duplicate", { identifier });
    seen.add(identifier);
  }
}

/** Refuses a dependency on an unknown key, or dependencies closing a loop. */
function checkOrder(edges: ReadonlyMap<string, readonly string[]>): void {
  for (const [key, after] of edges) {
    for (const required of after) {
      if (!edges.has(required)) throw new WorkRefusal("template-unknown", { key, required });
    }
  }
  const done = new Set<string>();
  const visit = (key: string, path: ReadonlySet<string>): void => {
    if (path.has(key)) throw new WorkRefusal("template-loop", { key });
    if (done.has(key)) return;
    for (const required of edges.get(key)!) visit(required, new Set([...path, key]));
    done.add(key);
  };
  for (const key of edges.keys()) visit(key, new Set());
}

/** Checks everything that needs no database, before anything is written. */
function checkConfiguration(configuration: WorkConfiguration, roleIds: Readonly<Record<string, string>>): void {
  const { taxRates, taskTypes, itemTypes, jobTasks, defaultTaxRate } = configuration;
  checkIdentifiers(taxRates.map(({ identifier }) => identifier));
  checkIdentifiers(taskTypes.map(({ identifier }) => identifier));
  checkIdentifiers(itemTypes.map(({ identifier }) => identifier));
  checkIdentifiers(jobTasks.map(({ key }) => key));
  const rates = new Set(taxRates.map(({ identifier }) => identifier));
  const types = new Set(taskTypes.map(({ identifier }) => identifier));
  for (const { identifier, basisPoints } of taxRates) {
    if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) {
      throw new WorkRefusal("tax-rate-invalid", { identifier });
    }
  }
  for (const { identifier, roles, durationMinutes } of taskTypes) {
    for (const role of roles) {
      if (!Object.hasOwn(roleIds, role)) throw new WorkRefusal("role-unknown", { role });
    }
    if (durationMinutes !== undefined && (!Number.isInteger(durationMinutes) || durationMinutes <= 0)) {
      throw new WorkRefusal("duration-invalid", { identifier });
    }
  }
  const checkTaskType = (taskType: string) => {
    if (!types.has(taskType)) throw new WorkRefusal("task-type-unknown", { taskType });
  };
  for (const { identifier, taxRate = defaultTaxRate, basePrice, tasks } of itemTypes) {
    if (taxRate === undefined || !rates.has(taxRate)) {
      throw new WorkRefusal("tax-rate-unknown", { identifier, taxRate: taxRate ?? null });
    }
    if (basePrice) checkAmount(basePrice.amount, "price-invalid");
    checkIdentifiers(tasks.map(({ key }) => key));
    for (const { taskType } of tasks) checkTaskType(taskType);
    checkOrder(new Map(tasks.map(({ key, after = [] }) => [key, after])));
  }
  for (const { taskType } of jobTasks) checkTaskType(taskType);
  checkOrder(new Map(jobTasks.map(({ key, after }) => [key, Array.isArray(after) ? after : []])));
}

/** Makes or removes a presence row holding only its thing. */
async function setMark(database: Database, table: string, column: string, id: string, present: boolean) {
  if (present) {
    await sql`insert into ${sql.table(table)} (${sql.ref(column)}) values (${id}) on conflict (${sql.ref(column)}) do nothing`.execute(
      database,
    );
  } else {
    await sql`delete from ${sql.table(table)} where ${sql.ref(column)} = ${id}`.execute(database);
  }
}

/** Makes a task type's Roles exactly `roleIds`: deletes the others first, then adds the missing. */
async function setTaskTypeRoles(database: Database, taskTypeId: string, roleIds: readonly string[]) {
  await database
    .deleteFrom("task_type_role")
    .where("task_type_id", "=", taskTypeId)
    .where(sql<boolean>`not (role_id = any(${sql.val(roleIds)}::uuid[]))`)
    .execute();
  for (const role_id of roleIds) {
    await database
      .insertInto("task_type_role")
      .values({ task_type_id: taskTypeId, role_id })
      .onConflict((conflict) => conflict.columns(["task_type_id", "role_id"]).doNothing())
      .execute();
  }
}

/** Adds or updates a row by identifier (case aside), returning its id. */
async function putIdentified(
  database: Database,
  table: "tax_rate" | "task_type" | "item_type",
  identifier: string,
  values: Readonly<Record<string, string | number>>,
): Promise<string> {
  const columns = ["identifier", ...Object.keys(values)];
  const settings = Object.keys(values).map((column) => sql`${sql.ref(column)} = excluded.${sql.ref(column)}`);
  const update =
    settings.length > 0
      ? sql`do update set ${sql.join(settings)}`
      : sql`do update set identifier = excluded.identifier`;
  const { rows } = await sql<{
    id: string;
  }>`insert into ${sql.table(table)} (${sql.join(columns.map((column) => sql.ref(column)))})
    values (${sql.join([identifier, ...Object.values(values)])})
    on conflict (lower(identifier)) ${update} returning id`.execute(database);
  return rows[0]!.id;
}

/** Writes the tax rates, answering each identifier's id. */
async function writeTaxRates(database: Database, { taxRates }: WorkConfiguration) {
  const ids = new Map<string, string>();
  for (const { identifier, basisPoints } of taxRates) {
    ids.set(identifier, await putIdentified(database, "tax_rate", identifier, { basis_points: basisPoints }));
  }
  return ids;
}

/** Writes the task types with their Roles, durations and marks, answering each identifier's id. */
async function writeTaskTypes(
  database: Database,
  { taskTypes }: WorkConfiguration,
  roleIds: Readonly<Record<string, string>>,
) {
  const ids = new Map<string, string>();
  for (const taskType of taskTypes) {
    const id = await putIdentified(database, "task_type", taskType.identifier, {});
    ids.set(taskType.identifier, id);
    await setTaskTypeRoles(
      database,
      id,
      taskType.roles.map((role) => roleIds[role]!),
    );
    if (taskType.durationMinutes === undefined) {
      await database.deleteFrom("task_type_duration").where("task_type_id", "=", id).execute();
    } else {
      await database
        .insertInto("task_type_duration")
        .values({ task_type_id: id, minutes: taskType.durationMinutes })
        .onConflict((conflict) => conflict.column("task_type_id").doUpdateSet({ minutes: taskType.durationMinutes! }))
        .execute();
    }
    for (const [field, table] of Object.entries(TASK_TYPE_MARKS)) {
      await setMark(database, table, "task_type_id", id, taskType[field as keyof typeof TASK_TYPE_MARKS] === true);
    }
    await setMark(database, "task_type_gate_delivery", "task_type_id", id, taskType.gate === "delivery");
  }
  return ids;
}

/** Writes the item types with their prices, units, withdrawal cases and task templates; answers what changed price. */
async function writeItemTypes(
  database: Database,
  { itemTypes, defaultTaxRate }: WorkConfiguration,
  taxRateIds: ReadonlyMap<string, string>,
  taskTypeIds: ReadonlyMap<string, string>,
  kept: KeptRow[],
) {
  const ids = new Map<string, string>();
  const repriced: string[] = [];
  for (const itemType of itemTypes) {
    const taxRateId = taxRateIds.get((itemType.taxRate ?? defaultTaxRate)!)!;
    const before = await database
      .selectFrom("item_type")
      .leftJoin("item_type_base_price", "item_type_base_price.item_type_id", "item_type.id")
      .select(["item_type.tax_rate_id", "item_type_base_price.amount"])
      .where(sql`lower(item_type.identifier)`, "=", itemType.identifier)
      .executeTakeFirst();
    const id = await putIdentified(database, "item_type", itemType.identifier, { tax_rate_id: taxRateId });
    ids.set(itemType.identifier, id);
    const amount = itemType.basePrice?.amount;
    if (amount === undefined) {
      await database.deleteFrom("item_type_base_price").where("item_type_id", "=", id).execute();
    } else {
      await database
        .insertInto("item_type_base_price")
        .values({ item_type_id: id, amount })
        .onConflict((conflict) => conflict.column("item_type_id").doUpdateSet({ amount }))
        .execute();
      if (before?.amount == null || Number(before.amount) !== amount || before.tax_rate_id !== taxRateId) {
        repriced.push(id);
      }
    }
    const unit = itemType.unit ?? "unit";
    for (const [key, table] of Object.entries(UNIT_TABLES))
      await setMark(database, table, "item_type_id", id, key === unit);
    for (const [key, table] of Object.entries(WITHDRAWAL_TABLES)) {
      await setMark(database, table, "item_type_id", id, key === itemType.withdrawal);
    }

    const templateIds = new Map<string, string>();
    for (const [position, { key, taskType }] of itemType.tasks.entries()) {
      const values = { task_type_id: taskTypeIds.get(taskType)!, position };
      const { id: templateId } = await database
        .insertInto("task_template")
        .values({ item_type_id: id, key, ...values })
        .onConflict((conflict) => conflict.columns(["item_type_id", "key"]).doUpdateSet(values))
        .returning("id")
        .executeTakeFirstOrThrow();
      templateIds.set(key, templateId);
    }
    await sql`delete from task_template_dependency where item_type_id = ${id}`.execute(database);
    for (const { key, after = [] } of itemType.tasks) {
      for (const required of after) {
        await database
          .insertInto("task_template_dependency")
          .values({
            item_type_id: id,
            task_template_id: templateIds.get(key)!,
            required_task_template_id: templateIds.get(required)!,
          })
          .execute();
      }
    }
    const left = await database
      .selectFrom("task_template")
      .select(["id", "key"])
      .select((expression) =>
        expression
          .exists(
            expression
              .selectFrom("task_template_origin")
              .select("task_template_origin.id")
              .whereRef("task_template_origin.task_template_id", "=", "task_template.id"),
          )
          .as("used"),
      )
      .where("item_type_id", "=", id)
      .where(sql<boolean>`not (task_template.id = any(${sql.val([...templateIds.values()])}::uuid[]))`)
      .orderBy("key")
      .execute();
    for (const template of left) {
      if (template.used) kept.push({ table: "task_template", identifier: `${itemType.identifier}/${template.key}` });
      else await database.deleteFrom("task_template").where("id", "=", template.id).execute();
    }
  }
  return { ids, repriced };
}

/** Writes the job-level task templates with their marks and order. */
async function writeJobTasks(
  database: Database,
  { jobTasks }: WorkConfiguration,
  taskTypeIds: ReadonlyMap<string, string>,
) {
  const ids = new Map<string, string>();
  for (const [position, { key, taskType, after, optional }] of jobTasks.entries()) {
    const values = { task_type_id: taskTypeIds.get(taskType)!, position };
    const { id } = await database
      .insertInto("job_task_template")
      .values({ key, ...values })
      .onConflict((conflict) => conflict.column("key").doUpdateSet(values))
      .returning("id")
      .executeTakeFirstOrThrow();
    ids.set(key, id);
    await setMark(database, "job_task_template_after_items", "job_task_template_id", id, after === "items-done");
    await setMark(database, "job_task_template_optional", "job_task_template_id", id, optional);
  }
  await sql`delete from job_task_template_dependency
    where job_task_template_id = any(${sql.val([...ids.values()])}::uuid[])`.execute(database);
  for (const { key, after } of jobTasks) {
    for (const required of Array.isArray(after) ? after : []) {
      await database
        .insertInto("job_task_template_dependency")
        .values({ job_task_template_id: ids.get(key)!, required_job_task_template_id: ids.get(required)! })
        .execute();
    }
  }
  return ids;
}

/**
 * Deletes the rows of a configuration table left out (not in `declared`), unless `used` (a SQL condition on the row)
 * says other rows still need them: those are answered as kept.
 */
async function deleteLeftOut(
  database: Database,
  table: "tax_rate" | "task_type" | "item_type" | "job_task_template",
  declared: readonly string[],
  used: ReturnType<typeof sql>,
  kept: KeptRow[],
) {
  const name = table === "job_task_template" ? sql.ref("key") : sql.ref("identifier");
  const { rows } = await sql<{ id: string; name: string; used: boolean }>`
    select id, ${name} as name, ${used} as used from ${sql.table(table)}
    where not (id = any(${sql.val(declared)}::uuid[])) order by name`.execute(database);
  for (const row of rows) {
    if (row.used) kept.push({ table, identifier: row.name });
    else await sql`delete from ${sql.table(table)} where id = ${row.id}`.execute(database);
  }
}

/**
 * Writes a company's declared configuration (its tax rates, task types with their Roles, item types with their
 * prices, units, withdrawal cases and task templates, and job-level tasks) into the configuration tables, all or
 * nothing: each row is added or updated by its identifier (a template by its key), lists keep their order as
 * positions, and dependencies, Roles and marks become exactly what is declared. An identifier left out is deleted,
 * unless other rows still need it (items of the type, tasks made from a template, rows naming a tax rate or a task
 * type): those are answered in `kept` (`{ table, identifier }`, a template as `item-type/key`) for the platform to mark
 * retired. A base price (or tax rate) that changes is copied to every item of the type without a manual price
 * (`item_price_manual`), not canceled, on a job neither canceled nor with an open or accepted quotation. Role
 * identifiers become ids through `roleIds`.
 *
 * Refusals: `identifier-invalid`, `identifier-duplicate`, `tax-rate-invalid`, `duration-invalid`, `price-invalid`,
 * `role-unknown` (not in `roleIds`, or no such Role), `task-type-unknown`, `tax-rate-unknown` (also when an item type
 * names none and there is no `defaultTaxRate`), `template-unknown` (an `after` naming no key of its list) and
 * `template-loop`.
 *
 * @example
 * const { kept } = await writeWorkConfiguration(database, configuration, { roleIds: { workshop: roleId } });
 */
export async function writeWorkConfiguration(
  database: Database,
  configuration: WorkConfiguration,
  { roleIds }: WorkConfigurationWriteOptions,
): Promise<WorkConfigurationWritten> {
  checkConfiguration(configuration, roleIds);
  try {
    return await inTransaction(database, async (transaction) => {
      const kept: KeptRow[] = [];
      const taxRateIds = await writeTaxRates(transaction, configuration);
      const taskTypeIds = await writeTaskTypes(transaction, configuration, roleIds);
      const itemTypes = await writeItemTypes(transaction, configuration, taxRateIds, taskTypeIds, kept);
      const jobTaskIds = await writeJobTasks(transaction, configuration, taskTypeIds);
      await deleteLeftOut(
        transaction,
        "job_task_template",
        [...jobTaskIds.values()],
        sql`exists (select 1 from task_job_template_origin where job_task_template_id = job_task_template.id)`,
        kept,
      );
      await deleteLeftOut(
        transaction,
        "item_type",
        [...itemTypes.ids.values()],
        sql`exists (select 1 from item where item_type_id = item_type.id)`,
        kept,
      );
      await deleteLeftOut(
        transaction,
        "task_type",
        [...taskTypeIds.values()],
        sql`(exists (select 1 from task_template where task_type_id = task_type.id)
          or exists (select 1 from job_task_template where task_type_id = task_type.id)
          or exists (select 1 from task where task_type_id = task_type.id))`,
        kept,
      );
      await deleteLeftOut(
        transaction,
        "tax_rate",
        [...taxRateIds.values()],
        sql`(exists (select 1 from item_type where tax_rate_id = tax_rate.id)
          or exists (select 1 from item_price where tax_rate_id = tax_rate.id))`,
        kept,
      );
      for (const itemTypeId of itemTypes.repriced) await copyBasePrice(transaction, { itemTypeId });
      kept.sort((a, b) => a.table.localeCompare(b.table) || a.identifier.localeCompare(b.identifier));
      return { kept };
    });
  } catch (error) {
    if (databaseErrorCode(error) === "23503") throw new WorkRefusal("role-unknown");
    throw error;
  }
}
