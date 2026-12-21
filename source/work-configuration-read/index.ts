import { sql, type Kysely } from "kysely";
import { readMoney } from "@sharadox/work-web-library/money-read";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type {
  ItemTypeConfiguration,
  ItemUnit,
  ItemWithdrawal,
  JobTaskConfiguration,
  TaskTypeConfiguration,
  WorkConfiguration,
} from "@sharadox/work-web-library/work-configuration-write/type";

/** Whether a presence table has a row for the thing in `column`. */
const has = (table: string, column: string, outer: string) =>
  sql<boolean>`exists (select 1 from ${sql.table(table)} where ${sql.ref(`${table}.${column}`)} = ${sql.ref(outer)})`;

/** Groups rows by a key, keeping their order. */
function groupBy<Row>(rows: readonly Row[], key: (row: Row) => string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  return groups;
}

/**
 * Reads the configuration the work keeps, every row as it stands (also those kept after being left out), each list
 * in the order its rows were made (templates in their positions): the shape `writeWorkConfiguration` takes, with each
 * item type's tax rate named, flags only when set, and each task type's Roles named through `roleIds`, in alphabetical order (an id no
 * identifier maps to stays an id). Base prices are read in `currency`.
 *
 * @example
 * const configuration = await readWorkConfiguration(database, { currency: "EUR", roleIds });
 */
export async function readWorkConfiguration(
  database: Kysely<WorkDatabase>,
  { currency, roleIds = {} }: { currency: string; roleIds?: Readonly<Record<string, string>> },
): Promise<WorkConfiguration> {
  const roleNames = new Map(Object.entries(roleIds).map(([identifier, id]) => [id, identifier]));
  const taxRates = await database.selectFrom("tax_rate").select(["identifier", "basis_points"]).orderBy("id").execute();

  const taskTypeRows = await database
    .selectFrom("task_type")
    .leftJoin("task_type_duration", "task_type_duration.task_type_id", "task_type.id")
    .select(["task_type.id", "task_type.identifier", "task_type_duration.minutes"])
    .select([
      has("task_type_visit", "task_type_id", "task_type.id").as("visit"),
      has("task_type_before_acceptance", "task_type_id", "task_type.id").as("before_acceptance"),
      has("task_type_labor", "task_type_id", "task_type.id").as("labor"),
      has("task_type_gate_delivery", "task_type_id", "task_type.id").as("gate_delivery"),
    ])
    .orderBy("task_type.id")
    .execute();
  const roles = groupBy(
    await database.selectFrom("task_type_role").select(["task_type_id", "role_id"]).orderBy("id").execute(),
    ({ task_type_id }) => task_type_id,
  );
  const taskTypes = taskTypeRows.map((row): TaskTypeConfiguration => {
    const taskType: TaskTypeConfiguration = {
      identifier: row.identifier,
      roles: (roles.get(row.id) ?? []).map(({ role_id }) => roleNames.get(role_id) ?? role_id).sort(),
    };
    if (row.minutes !== null) taskType.durationMinutes = row.minutes;
    if (row.visit) taskType.visit = true;
    if (row.before_acceptance) taskType.beforeAcceptance = true;
    if (row.labor) taskType.labor = true;
    if (row.gate_delivery) taskType.gate = "delivery";
    return taskType;
  });

  const itemTypeRows = await database
    .selectFrom("item_type")
    .innerJoin("tax_rate", "tax_rate.id", "item_type.tax_rate_id")
    .leftJoin("item_type_base_price", "item_type_base_price.item_type_id", "item_type.id")
    .select(["item_type.id", "item_type.identifier", "tax_rate.identifier as tax_rate", "item_type_base_price.amount"])
    .select([
      sql<ItemUnit>`case when ${has("item_type_unit_piece", "item_type_id", "item_type.id")} then 'unit'
        when ${has("item_type_unit_meter", "item_type_id", "item_type.id")} then 'meter' else 'square-meter' end`.as(
        "unit",
      ),
      sql<ItemWithdrawal>`case when ${has("item_type_withdrawal_excluded", "item_type_id", "item_type.id")}
        then 'excluded-personalized'
        when ${has("item_type_withdrawal_service", "item_type_id", "item_type.id")} then 'service' else 'standard' end`.as(
        "withdrawal",
      ),
    ])
    .orderBy("item_type.id")
    .execute();
  const templates = groupBy(
    await database
      .selectFrom("task_template")
      .innerJoin("task_type", "task_type.id", "task_template.task_type_id")
      .select(["task_template.id", "task_template.item_type_id", "task_template.key", "task_type.identifier"])
      .orderBy("task_template.position")
      .orderBy("task_template.id")
      .execute(),
    ({ item_type_id }) => item_type_id,
  );
  const templateDependencies = groupBy(
    await database
      .selectFrom("task_template_dependency")
      .innerJoin("task_template as required", "required.id", "task_template_dependency.required_task_template_id")
      .select(["task_template_dependency.task_template_id", "required.key"])
      .orderBy("required.position")
      .orderBy("required.id")
      .execute(),
    ({ task_template_id }) => task_template_id,
  );
  const itemTypes = itemTypeRows.map((row): ItemTypeConfiguration => {
    const itemType: ItemTypeConfiguration = {
      identifier: row.identifier,
      unit: row.unit,
      taxRate: row.tax_rate,
      withdrawal: row.withdrawal,
      tasks: (templates.get(row.id) ?? []).map((template) => {
        const after = (templateDependencies.get(template.id) ?? []).map(({ key }) => key);
        return after.length > 0
          ? { key: template.key, taskType: template.identifier, after }
          : { key: template.key, taskType: template.identifier };
      }),
    };
    if (row.amount !== null) itemType.basePrice = readMoney(row.amount, currency);
    return itemType;
  });

  const jobTaskRows = await database
    .selectFrom("job_task_template")
    .innerJoin("task_type", "task_type.id", "job_task_template.task_type_id")
    .select(["job_task_template.id", "job_task_template.key", "task_type.identifier"])
    .select([
      has("job_task_template_after_items", "job_task_template_id", "job_task_template.id").as("after_items"),
      has("job_task_template_optional", "job_task_template_id", "job_task_template.id").as("optional"),
    ])
    .orderBy("job_task_template.position")
    .orderBy("job_task_template.id")
    .execute();
  const jobDependencies = groupBy(
    await database
      .selectFrom("job_task_template_dependency")
      .innerJoin(
        "job_task_template as required",
        "required.id",
        "job_task_template_dependency.required_job_task_template_id",
      )
      .select(["job_task_template_dependency.job_task_template_id", "required.key"])
      .orderBy("required.position")
      .orderBy("required.id")
      .execute(),
    ({ job_task_template_id }) => job_task_template_id,
  );
  const jobTasks = jobTaskRows.map((row): JobTaskConfiguration => {
    const jobTask: JobTaskConfiguration = { key: row.key, taskType: row.identifier, optional: row.optional };
    const after = (jobDependencies.get(row.id) ?? []).map(({ key }) => key);
    if (row.after_items) jobTask.after = "items-done";
    else if (after.length > 0) jobTask.after = after;
    return jobTask;
  });

  return {
    taxRates: taxRates.map(({ identifier, basis_points }) => ({ identifier, basisPoints: basis_points })),
    taskTypes,
    itemTypes,
    jobTasks,
  };
}
