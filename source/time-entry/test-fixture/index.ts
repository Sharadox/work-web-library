import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

/** A short random suffix keeping identifiers unique between tests sharing one database. */
const suffix = () => Math.random().toString(36).slice(2, 10);

/**
 * Rows for time tests, made straight in the tables: a job with an item, tasks of a labor or a non-labor task type on
 * the item or on the job, and staff members.
 *
 * @example
 * const fixture = createTimeFixture(memory);
 * const { jobId, taskId } = await fixture.task();
 */
export function createTimeFixture({ database }: TestWorkDatabase) {
  const taskType = async (labor: boolean) => {
    const { id } = await database
      .insertInto("task_type")
      .values({ identifier: `sewing-${suffix()}` })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (labor) await database.insertInto("task_type_labor").values({ task_type_id: id }).execute();
    return id;
  };
  const job = () =>
    database.transaction().execute(async (transaction) => {
      const rate = await transaction
        .insertInto("tax_rate")
        .values({ identifier: `standard-${suffix()}`, basis_points: 2300 })
        .returning("id")
        .executeTakeFirstOrThrow();
      const itemType = await transaction
        .insertInto("item_type")
        .values({ identifier: `sofa-${suffix()}`, tax_rate_id: rate.id })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction.insertInto("item_type_unit_piece").values({ item_type_id: itemType.id }).execute();
      await transaction.insertInto("item_type_withdrawal_excluded").values({ item_type_id: itemType.id }).execute();
      const { id: jobId } = await transaction
        .insertInto("job")
        .values({ client_party_id: crypto.randomUUID(), number: `T-${suffix()}`, title: "Sofá da sala" })
        .returning("id")
        .executeTakeFirstOrThrow();
      const { id: itemId } = await transaction
        .insertInto("item")
        .values({ job_id: jobId, item_type_id: itemType.id, position: 0, description: "Sofá", quantity: 1 })
        .returning("id")
        .executeTakeFirstOrThrow();
      return { jobId, itemId };
    });
  const task = async ({
    labor = true,
    onJob = false,
    within,
  }: { labor?: boolean; onJob?: boolean; within?: { jobId: string; itemId: string } } = {}) => {
    const { jobId, itemId } = within ?? (await job());
    const taskTypeId = await taskType(labor);
    const taskId = await database.transaction().execute(async (transaction) => {
      const { id } = await transaction
        .insertInto("task")
        .values({ task_type_id: taskTypeId, position: 0 })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (onJob) await transaction.insertInto("task_job").values({ task_id: id, job_id: jobId }).execute();
      else await transaction.insertInto("task_item").values({ task_id: id, item_id: itemId }).execute();
      return id;
    });
    return { jobId, itemId, taskId, taskTypeId };
  };
  const staffMember = async (name = "Rosa") =>
    (await database.insertInto("staff_member").values({ name }).returning("id").executeTakeFirstOrThrow()).id;
  const finish = async (taskId: string) => {
    await database.insertInto("task_started").values({ task_id: taskId }).execute();
    await database.insertInto("task_finished").values({ task_id: taskId }).execute();
  };
  const cancel = async (taskId: string) => {
    await database.insertInto("task_canceled").values({ task_id: taskId }).execute();
  };
  return { job, task, staffMember, finish, cancel };
}
