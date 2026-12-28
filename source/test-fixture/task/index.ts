import { sql, type Kysely, type RawBuilder } from "kysely";
import { createItemTasks } from "@sharadox/work-web-library/item-task-create";
import { EXAMPLE_WORK_OPTIONS } from "@sharadox/work-web-library/work";
import type { FeedOptions } from "@sharadox/work-web-library/feed-task-read/type";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** Monday 4 January 2027, 10:00 in Lisbon: the tests' today. */
export const TEST_NOW = new Date("2027-01-04T10:00:00Z");

/** The tests' options: the example ones, a fixed clock, weekdays from 09:00 to 17:00, a week's window. */
export const TEST_FEED_OPTIONS: FeedOptions = {
  ...EXAMPLE_WORK_OPTIONS,
  now: () => TEST_NOW,
  workdays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  hours: ["09:00", "17:00"],
  deadlineWindowDays: 7,
  showUpcomingDays: 14,
};

/** A configuration for the tests: Roles, task types, an item type with three templates, job templates. */
export interface TaskConfiguration {
  sewerRoleId: string;
  fitterRoleId: string;
  measurerRoleId: string;
  taxRateId: string;
  cuttingTypeId: string;
  sewingTypeId: string;
  upholsteryTypeId: string;
  deliveryTypeId: string;
  installationTypeId: string;
  measuringTypeId: string;
  /** An item type whose items get cutting → sewing → upholstery. */
  sofaTypeId: string;
  /** An item type with no template. */
  plainTypeId: string;
  cuttingTemplateId: string;
  sewingTemplateId: string;
  upholsteryTemplateId: string;
  /** Delivery, after the items. */
  deliveryTemplateId: string;
  /** Installation, optional (key `installation`), after delivery. */
  installationTemplateId: string;
}

const insertId = async (database: Kysely<WorkDatabase>, query: ReturnType<typeof sql<{ id: string }>>) =>
  (await query.execute(database)).rows[0]!.id;

/**
 * Seeds the tests' configuration: task types with their Roles and durations, an item type whose items get three
 * dependent tasks, a plain item type, and two job templates (delivery after the items; optional installation after
 * delivery).
 *
 * @example
 * const configuration = await seedTaskConfiguration(memory);
 */
export async function seedTaskConfiguration(memory: TestWorkDatabase): Promise<TaskConfiguration> {
  const { database } = memory;
  const sewerRoleId = await memory.createRole();
  const fitterRoleId = await memory.createRole();
  const measurerRoleId = await memory.createRole();
  const taxRateId = await insertId(
    database,
    sql`insert into tax_rate (identifier, basis_points) values ('standard', 2300) returning id`,
  );
  const type = async (identifier: string, roleId: string, minutes: number | null) => {
    const id = await insertId(database, sql`insert into task_type (identifier) values (${identifier}) returning id`);
    await sql`insert into task_type_role (task_type_id, role_id) values (${id}, ${roleId})`.execute(database);
    if (minutes !== null)
      await sql`insert into task_type_duration (task_type_id, minutes) values (${id}, ${minutes})`.execute(database);
    return id;
  };
  const cuttingTypeId = await type("cutting", sewerRoleId, 240);
  const sewingTypeId = await type("sewing", sewerRoleId, 960);
  const upholsteryTypeId = await type("upholstery", fitterRoleId, 1440);
  const deliveryTypeId = await type("delivery", fitterRoleId, 120);
  const installationTypeId = await type("installation", fitterRoleId, null);
  const measuringTypeId = await type("measuring", measurerRoleId, 60);
  await sql`insert into task_type_before_acceptance (task_type_id) values (${measuringTypeId})`.execute(database);
  const itemType = (identifier: string) =>
    database.transaction().execute(async (transaction) => {
      const id = await insertId(
        transaction,
        sql`insert into item_type (identifier, tax_rate_id) values (${identifier}, ${taxRateId}) returning id`,
      );
      await sql`insert into item_type_unit_piece (item_type_id) values (${id})`.execute(transaction);
      await sql`insert into item_type_withdrawal_standard (item_type_id) values (${id})`.execute(transaction);
      return id;
    });
  const sofaTypeId = await itemType("sofa");
  const plainTypeId = await itemType("plain");
  const template = (key: string, taskTypeId: string, position: number) =>
    insertId(
      database,
      sql`insert into task_template (item_type_id, key, task_type_id, position)
        values (${sofaTypeId}, ${key}, ${taskTypeId}, ${position}) returning id`,
    );
  const upholsteryTemplateId = await template("upholstery", upholsteryTypeId, 2);
  const cuttingTemplateId = await template("cutting", cuttingTypeId, 0);
  const sewingTemplateId = await template("sewing", sewingTypeId, 1);
  for (const [dependent, required] of [
    [sewingTemplateId, cuttingTemplateId],
    [upholsteryTemplateId, sewingTemplateId],
  ])
    await sql`insert into task_template_dependency (item_type_id, task_template_id, required_task_template_id)
      values (${sofaTypeId}, ${dependent}, ${required})`.execute(database);
  const deliveryTemplateId = await insertId(
    database,
    sql`insert into job_task_template (key, task_type_id, position) values ('delivery', ${deliveryTypeId}, 0) returning id`,
  );
  await sql`insert into job_task_template_after_items (job_task_template_id) values (${deliveryTemplateId})`.execute(
    database,
  );
  const installationTemplateId = await insertId(
    database,
    sql`insert into job_task_template (key, task_type_id, position) values ('installation', ${installationTypeId}, 1) returning id`,
  );
  await sql`insert into job_task_template_optional (job_task_template_id) values (${installationTemplateId})`.execute(
    database,
  );
  await sql`insert into job_task_template_dependency (job_task_template_id, required_job_task_template_id)
    values (${installationTemplateId}, ${deliveryTemplateId})`.execute(database);
  return {
    sewerRoleId,
    fitterRoleId,
    measurerRoleId,
    taxRateId,
    cuttingTypeId,
    sewingTypeId,
    upholsteryTypeId,
    deliveryTypeId,
    installationTypeId,
    measuringTypeId,
    sofaTypeId,
    plainTypeId,
    cuttingTemplateId,
    sewingTemplateId,
    upholsteryTemplateId,
    deliveryTemplateId,
    installationTemplateId,
  };
}

let jobCount = 0;

/**
 * Makes a job (a new client party id, a unique number), optionally created at a given time.
 *
 * @example
 * const jobId = await createTestJob(database);
 */
export async function createTestJob(
  database: Kysely<WorkDatabase>,
  { number, createdAt }: { number?: string; createdAt?: Date } = {},
): Promise<string> {
  jobCount += 1;
  const written = number ?? `J-TEST-${String(jobCount).padStart(5, "0")}`;
  const at = createdAt ?? new Date("2026-12-01T10:00:00Z");
  return insertId(
    database,
    sql`insert into job (client_party_id, number, title, created_at)
      values (uuidv7(), ${written}, 'A job', ${at}) returning id`,
  );
}

/**
 * Makes an item of a job.
 *
 * @example
 * const itemId = await createTestItem(database, { jobId, itemTypeId, position: 0 });
 */
export async function createTestItem(
  database: Kysely<WorkDatabase>,
  { jobId, itemTypeId, position = 0 }: { jobId: string; itemTypeId: string; position?: number },
): Promise<string> {
  return insertId(
    database,
    sql`insert into item (job_id, item_type_id, position, description, quantity)
      values (${jobId}, ${itemTypeId}, ${position}, 'A sofa', 1) returning id`,
  );
}

let quotationCount = 0;

/**
 * Sends a quotation of a job (at `sentAt`) and, unless `accepted` is false, accepts it (at `acceptedAt`).
 *
 * @example
 * await acceptTestJob(database, jobId, { acceptedAt: new Date("2026-12-10T10:00:00Z") });
 */
export async function acceptTestJob(
  database: Kysely<WorkDatabase>,
  jobId: string,
  {
    sentAt = new Date("2026-12-05T10:00:00Z"),
    acceptedAt = new Date("2026-12-10T10:00:00Z"),
    accepted = true,
  }: { sentAt?: Date; acceptedAt?: Date; accepted?: boolean } = {},
): Promise<string> {
  quotationCount += 1;
  const sha = "0".repeat(64);
  return database.transaction().execute(async (transaction) => {
    const quotationId = await insertId(
      transaction,
      sql`insert into quotation (job_id, version, number, valid_until, net_amount, tax_amount, total_amount)
        values (${jobId}, ${quotationCount}, ${`Q-TEST-${quotationCount}`}, '2027-12-31', 100, 23, 123) returning id`,
    );
    await sql`insert into quotation_sent (quotation_id, created_at) values (${quotationId}, ${sentAt})`.execute(
      transaction,
    );
    if (accepted)
      await sql`insert into quotation_accepted (quotation_id, typed_name, ip_address, user_agent, terms_sha_256, pdf_sha_256, created_at)
        values (${quotationId}, 'Ana', '127.0.0.1', 'Test', ${sha}, ${sha}, ${acceptedAt})`.execute(transaction);
    return quotationId;
  });
}

/**
 * Runs statements one after another in one transaction (a prepared statement holds one command; types are checked at
 * commit).
 *
 * @example
 * await runSql(database, sql`insert into task_started (task_id) values (${id})`, sql`insert into task_finished (task_id) values (${id})`);
 */
export async function runSql(database: Kysely<WorkDatabase>, ...queries: RawBuilder<unknown>[]): Promise<void> {
  await database.transaction().execute(async (transaction) => {
    for (const query of queries) await query.execute(transaction);
  });
}

/** A job with one sofa item and its three tasks. */
export interface TestSofaJob {
  jobId: string;
  itemId: string;
  cuttingId: string;
  sewingId: string;
  upholsteryId: string;
}

/**
 * Makes a job with one sofa item and its tasks (cutting → sewing → upholstery), accepted unless told not to.
 *
 * @example
 * const { jobId, cuttingId } = await createTestSofaJob(database, configuration);
 */
export async function createTestSofaJob(
  database: Kysely<WorkDatabase>,
  configuration: TaskConfiguration,
  { accepted = true, acceptedAt, number }: { accepted?: boolean; acceptedAt?: Date; number?: string } = {},
): Promise<TestSofaJob> {
  const jobId = await createTestJob(database, { number });
  const itemId = await createTestItem(database, { jobId, itemTypeId: configuration.sofaTypeId });
  const [cuttingId, sewingId, upholsteryId] = (await createItemTasks(database, itemId)) as [string, string, string];
  if (accepted) await acceptTestJob(database, jobId, { acceptedAt });
  return { jobId, itemId, cuttingId, sewingId, upholsteryId };
}
