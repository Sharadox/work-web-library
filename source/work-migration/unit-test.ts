import { createHash } from "node:crypto";
import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createWorkMigrations,
  WORK_MIGRATION_TABLE,
  WORK_OUTSIDE_REFERENCES,
  WORK_TABLES,
} from "@sharadox/work-web-library/work-migration";
import { migrate } from "@sharadox/database-web-library/migration";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import { createTestWorkDatabase } from "@sharadox/work-web-library/test-work-database";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";
import type { TestWorkDatabase } from "@sharadox/work-web-library/test-work-database/type";

let memory: TestWorkDatabase;
beforeAll(async () => {
  memory = await createTestWorkDatabase();
});
afterAll(() => memory.close());

test("names the migration table and refuses tables that aren't plain names", () => {
  expect(WORK_MIGRATION_TABLE).toBe("work_migration");
  expect(createWorkMigrations().map(({ name }) => name)).toEqual([
    "0001-work",
    "0002-time-stop",
    "0003-quotation-line-unit",
    "0004-change-order-total",
  ]);
  expect(() => createWorkMigrations({ accountTable: "account.account; drop" })).toThrow("is not a plain table name");
  expect(() => createWorkMigrations({ roleTable: "account.role; drop" })).toThrow("is not a plain table name");
  expect(createWorkMigrations({ schema: "shop" })[0]!.sql).toContain("set search_path = shop");
});

test("never changes an applied migration", () => {
  const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
  expect(sha256(createWorkMigrations()[0]!.sql)).toBe(
    "f80842b740e43f7af5d512845ec344e6d8a7a64873e2427275a9d3697cc16fc7",
  );
  expect(createWorkMigrations({ schema: "shop" })[1]!.sql).toContain("set search_path = shop");
  expect(createWorkMigrations({ schema: "shop" })[2]!.sql).toContain("set search_path = shop");
});

test("lists every table it makes", async () => {
  const { rows } = await sql<{ table_name: string }>`select table_name from information_schema.tables
    where table_schema = 'platform' and table_name <> ${WORK_MIGRATION_TABLE}`.execute(memory.database);
  expect(rows.map(({ table_name }) => table_name).sort()).toEqual([...WORK_TABLES].sort());
  for (const reference of WORK_OUTSIDE_REFERENCES) expect(WORK_TABLES).toContain(reference.table);
});

type Database = TestWorkDatabase["database"];
const run = <Result>(work: (transaction: Database) => Promise<Result>) => memory.database.transaction().execute(work);
const uuid = () => "0190a000-0000-7000-8000-000000000000".replace(/0{12}$/, String(Math.random()).slice(2, 14));

/** A tax rate, a task type and an item type of one unit and one withdrawal case. */
async function configuration() {
  return run(async (transaction) => {
    const rate = await transaction
      .insertInto("tax_rate")
      .values({ identifier: `standard-${Math.random().toString(36).slice(2, 8)}`, basis_points: 2300 })
      .returning("id")
      .executeTakeFirstOrThrow();
    const taskType = await transaction
      .insertInto("task_type")
      .values({ identifier: `sewing-${Math.random().toString(36).slice(2, 8)}` })
      .returning("id")
      .executeTakeFirstOrThrow();
    const itemType = await transaction
      .insertInto("item_type")
      .values({ identifier: `sofa-${Math.random().toString(36).slice(2, 8)}`, tax_rate_id: rate.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto("item_type_unit_piece").values({ item_type_id: itemType.id }).execute();
    await transaction.insertInto("item_type_withdrawal_excluded").values({ item_type_id: itemType.id }).execute();
    return { taxRateId: rate.id, taskTypeId: taskType.id, itemTypeId: itemType.id };
  });
}

let jobCount = 0;
/** A job with one item, and a task on the item. */
async function job() {
  const { taskTypeId, itemTypeId } = await configuration();
  return run(async (transaction) => {
    jobCount += 1;
    const { id: jobId } = await transaction
      .insertInto("job")
      .values({ client_party_id: uuid(), number: `T-${jobCount}`, title: "Sofá da sala" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const { id: itemId } = await transaction
      .insertInto("item")
      .values({ job_id: jobId, item_type_id: itemTypeId, position: 0, description: "Sofá", quantity: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();
    const task = async () => {
      const { id } = await transaction
        .insertInto("task")
        .values({ task_type_id: taskTypeId, position: 0 })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction.insertInto("task_item").values({ task_id: id, item_id: itemId }).execute();
      return id;
    };
    return { jobId, itemId, taskTypeId, itemTypeId, taskIds: [await task(), await task(), await task()] };
  });
}

/** A quotation of a job, with no facts yet. */
async function quotation(jobId: string, version = 1) {
  const { id } = await memory.database
    .insertInto("quotation")
    .values({
      job_id: jobId,
      version,
      number: `Q-${jobId.slice(-6)}-${version}`,
      valid_until: "2027-01-20",
      net_amount: 100,
      tax_amount: 23,
      total_amount: 123,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return id;
}

test("an item type has exactly one unit and one withdrawal case, checked at commit", async () => {
  const { taxRateId } = await configuration();
  await expect(
    run(async (transaction) => {
      const { id } = await transaction
        .insertInto("item_type")
        .values({ identifier: "cushion-test", tax_rate_id: taxRateId })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction.insertInto("item_type_unit_meter").values({ item_type_id: id }).execute();
    }),
  ).rejects.toThrow("item_type has 0 type rows (exactly-one)");
  await expect(
    run((transaction) => transaction.insertInto("task_type").values({ identifier: "Not Kebab" }).execute()),
  ).rejects.toThrow("task_type_identifier_check");
});

test("identifiers are unique whatever their case", async () => {
  await run((transaction) => transaction.insertInto("task_type").values({ identifier: "cutting-unique" }).execute());
  await expect(
    run((transaction) =>
      transaction.insertInto("tax_rate").values({ identifier: "cutting-unique", basis_points: 10001 }).execute(),
    ),
  ).rejects.toThrow("tax_rate_basis_points_check");
  await expect(
    run((transaction) => transaction.insertInto("task_type").values({ identifier: "cutting-unique" }).execute()),
  ).rejects.toThrow("task_type_identifier_key");
});

test("task templates depend only within their item type, never in a loop", async () => {
  const { itemTypeId, taskTypeId } = await configuration();
  const other = await configuration();
  const template = async (item_type_id: string, key: string) =>
    (
      await memory.database
        .insertInto("task_template")
        .values({ item_type_id, key, task_type_id: taskTypeId, position: 0 })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  const cutting = await template(itemTypeId, "cutting");
  const sewing = await template(itemTypeId, "sewing");
  const elsewhere = await template(other.itemTypeId, "sewing");
  const depend = (task_template_id: string, required_task_template_id: string, item_type_id = itemTypeId) =>
    memory.database
      .insertInto("task_template_dependency")
      .values({ item_type_id, task_template_id, required_task_template_id })
      .execute();
  await depend(sewing, cutting);
  await expect(depend(cutting, sewing)).rejects.toThrow("task_template_dependency would close a loop");
  await expect(depend(cutting, cutting)).rejects.toThrow("would close a loop");
  await expect(depend(elsewhere, cutting)).rejects.toThrow("task_template_dependency_task_template_fkey");
  await expect(memory.database.deleteFrom("task_type").where("id", "=", taskTypeId).execute()).rejects.toThrow(
    "task_template_task_type_id_fkey",
  );
});

test("job task templates never depend in a loop", async () => {
  const { taskTypeId } = await configuration();
  const template = async (key: string) =>
    (
      await memory.database
        .insertInto("job_task_template")
        .values({ key, task_type_id: taskTypeId, position: 0 })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  const collection = await template("collection");
  const delivery = await template("delivery");
  await memory.database
    .insertInto("job_task_template_dependency")
    .values({ job_task_template_id: delivery, required_job_task_template_id: collection })
    .execute();
  await expect(
    memory.database
      .insertInto("job_task_template_dependency")
      .values({ job_task_template_id: collection, required_job_task_template_id: delivery })
      .execute(),
  ).rejects.toThrow("would close a loop");
});

test("a terms version never changes", async () => {
  const { id } = await memory.database
    .insertInto("terms_version")
    .values({ identifier: "2027-01", locale_identifier: "pt", sha_256: "a".repeat(64), file_id: uuid() })
    .returning("id")
    .executeTakeFirstOrThrow();
  await expect(
    memory.database
      .updateTable("terms_version")
      .set({ sha_256: "b".repeat(64) })
      .where("id", "=", id)
      .execute(),
  ).rejects.toThrow("a terms version never changes");
});

test("a task belongs to exactly one item or job, and depends only on tasks of its own job, never in a loop", async () => {
  const one = await job();
  const two = await job();
  await expect(
    run((transaction) =>
      transaction.insertInto("task").values({ task_type_id: one.taskTypeId, position: 0 }).execute(),
    ),
  ).rejects.toThrow("task has 0 type rows (exactly-one)");
  const [cutting, sewing, upholstery] = one.taskIds as [string, string, string];
  const depend = (task_id: string, required_task_id: string) =>
    memory.database.insertInto("task_dependency").values({ task_id, required_task_id }).execute();
  await depend(sewing, cutting);
  await depend(upholstery, sewing);
  await expect(depend(cutting, upholstery)).rejects.toThrow("task_dependency would close a loop");
  await expect(depend(cutting, two.taskIds[0]!)).rejects.toThrow("a task depends only on tasks of its own job");
  // A job task belongs to the job directly.
  const jobTask = await run(async (transaction) => {
    const { id } = await transaction
      .insertInto("task")
      .values({ task_type_id: one.taskTypeId, position: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto("task_job").values({ task_id: id, job_id: one.jobId }).execute();
    return id;
  });
  await depend(jobTask, upholstery);
});

test("task_open keeps the tasks neither finished nor canceled; facts refuse impossible combinations", async () => {
  const { taskIds } = await job();
  const [first, second] = taskIds as [string, string];
  const open = async () =>
    (await memory.database.selectFrom("task_open").select("task_id").where("task_id", "in", taskIds).execute()).map(
      ({ task_id }) => task_id,
    );
  expect((await open()).sort()).toEqual([...taskIds].sort());
  await expect(memory.database.insertInto("task_finished").values({ task_id: first }).execute()).rejects.toThrow(
    "a task is finished only once started",
  );
  await memory.database.insertInto("task_started").values({ task_id: first }).execute();
  await memory.database.insertInto("task_finished").values({ task_id: first }).execute();
  expect(await open()).not.toContain(first);
  await expect(memory.database.insertInto("task_canceled").values({ task_id: first }).execute()).rejects.toThrow(
    "a finished task is never canceled",
  );
  await expect(
    memory.database.insertInto("task_hold").values({ task_id: first, reason_text: "Waiting" }).execute(),
  ).rejects.toThrow("isn't put on hold");
  // Reopening deletes the finish: the task is open again.
  await memory.database.deleteFrom("task_finished").where("task_id", "=", first).execute();
  expect(await open()).toContain(first);
  await memory.database.insertInto("task_canceled").values({ task_id: second }).execute();
  expect(await open()).not.toContain(second);
  await memory.database.deleteFrom("task_canceled").where("task_id", "=", second).execute();
  expect(await open()).toContain(second);
});

test("quotation facts make a state, and a job has one open quotation at a time", async () => {
  const { jobId, itemId } = await job();
  const first = await quotation(jobId, 1);
  const fact = (table: "quotation_sent" | "quotation_expired" | "quotation_withdrawn", quotation_id: string) =>
    run((transaction) => transaction.insertInto(table).values({ quotation_id }).execute());
  await expect(fact("quotation_expired", first)).rejects.toThrow("only once sent");
  await fact("quotation_sent", first);
  const second = await quotation(jobId, 2);
  await expect(fact("quotation_sent", second)).rejects.toThrow("a job has one open quotation at a time");
  // Sending a new version withdraws the open one in the same transaction.
  await run(async (transaction) => {
    await transaction.insertInto("quotation_withdrawn").values({ quotation_id: first }).execute();
    await transaction.insertInto("quotation_sent").values({ quotation_id: second }).execute();
  });
  await expect(fact("quotation_expired", first)).rejects.toThrow("a withdrawn quotation is never accepted");
  await fact("quotation_expired", second);
  await expect(
    run(async (transaction) => {
      const { id } = await transaction
        .insertInto("quotation_declined")
        .values({ quotation_id: second })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction
        .insertInto("quotation_declined_reason")
        .values({ quotation_declined_id: id, reason_text: "Caro" })
        .execute();
    }),
  ).rejects.toThrow("only one of them");
  // Extending deletes the expiry.
  await run((transaction) => transaction.deleteFrom("quotation_expired").where("quotation_id", "=", second).execute());
  await expect(
    memory.database
      .insertInto("quotation_line")
      .values({
        quotation_id: second,
        position: 0,
        item_id: (await job()).itemId,
        description: "Sofá",
        quantity: 1,
        unit_amount: 123,
        gross_amount: 123,
        discount_amount: 0,
        job_discount_amount: 0,
        net_amount: 100,
        tax_rate_basis_points: 2300,
        tax_amount: 23,
      })
      .execute(),
  ).rejects.toThrow("a quotation line is an item of its own job");
  await memory.database
    .insertInto("quotation_line")
    .values({
      quotation_id: second,
      position: 0,
      item_id: itemId,
      description: "Sofá",
      quantity: "1.5",
      unit_amount: 82,
      gross_amount: 123,
      discount_amount: 0,
      job_discount_amount: 0,
      net_amount: 100,
      tax_rate_basis_points: 2300,
      tax_amount: 23,
    })
    .execute();
  await expect(memory.database.deleteFrom("item").where("id", "=", itemId).execute()).rejects.toThrow(
    "quotation_line_item_id_fkey",
  );
  await expect(
    memory.database
      .insertInto("quotation")
      .values({
        job_id: jobId,
        version: 3,
        number: "Q-wrong",
        valid_until: "2027-01-20",
        net_amount: 100,
        tax_amount: 23,
        total_amount: 124,
      })
      .execute(),
  ).rejects.toThrow("quotation_total_check");
});

test("a discount has exactly one target and one kind", async () => {
  const { jobId } = await job();
  await expect(
    run(async (transaction) => {
      const { id } = await transaction
        .insertInto("discount")
        .values({ description: "Cliente habitual" })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction.insertInto("discount_job").values({ discount_id: id, job_id: jobId }).execute();
    }),
  ).rejects.toThrow("discount has 0 type rows (exactly-one)");
});

test("approvals: of their own job, approved or rejected only once sent, one ending", async () => {
  const one = await job();
  const two = await job();
  const approval = await run(async (transaction) => {
    const { id } = await transaction
      .insertInto("approval")
      .values({ job_id: one.jobId, title: "Tecido" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto("approval_material").values({ approval_id: id }).execute();
    return id;
  });
  await expect(
    memory.database.insertInto("approval_item").values({ approval_id: approval, item_id: two.itemId }).execute(),
  ).rejects.toThrow("an approval concerns items of its own job");
  await expect(
    memory.database
      .insertInto("approval_blocks_task")
      .values({ approval_id: approval, task_id: two.taskIds[0]! })
      .execute(),
  ).rejects.toThrow("an approval blocks tasks of its own job");
  const reject = () =>
    run((transaction) =>
      transaction
        .insertInto("approval_rejected")
        .values({ approval_id: approval, comment_text: "Outra cor" })
        .execute(),
    );
  await expect(reject()).rejects.toThrow("only once sent");
  await run((transaction) => transaction.insertInto("approval_sent").values({ approval_id: approval }).execute());
  await reject();
  await expect(
    run((transaction) => transaction.insertInto("approval_withdrawn").values({ approval_id: approval }).execute()),
  ).rejects.toThrow("only one of them");
});

test("change orders change items of their own job, and never once applied", async () => {
  const one = await job();
  const two = await job();
  const { id } = await memory.database
    .insertInto("change_order")
    .values({ job_id: one.jobId, number: 1 })
    .returning("id")
    .executeTakeFirstOrThrow();
  await expect(
    memory.database
      .insertInto("change_order_item_removed")
      .values({ change_order_id: id, item_id: two.itemId })
      .execute(),
  ).rejects.toThrow("a change order changes items of its own job");
  await memory.database
    .insertInto("change_order_price_changed")
    .values({ change_order_id: id, item_id: one.itemId, unit_amount_before: 100, unit_amount_after: 120 })
    .execute();
  await memory.database.insertInto("change_order_applied").values({ change_order_id: id }).execute();
  await expect(
    memory.database
      .insertInto("change_order_item_removed")
      .values({ change_order_id: id, item_id: one.itemId })
      .execute(),
  ).rejects.toThrow("an applied change order never changes");
});

test("time entries: one running per staff member, ending stops it, never ending before it starts", async () => {
  const { taskIds } = await job();
  const { id: staffMemberId } = await memory.database
    .insertInto("staff_member")
    .values({ name: "Rosa" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const entry = async () =>
    await memory.database
      .insertInto("time_entry")
      .values({ task_id: taskIds[0]!, staff_member_id: staffMemberId })
      .returning(["id", "created_at"])
      .executeTakeFirstOrThrow();
  const first = await entry();
  await memory.database
    .insertInto("time_entry_running")
    .values({ time_entry_id: first.id, staff_member_id: staffMemberId })
    .execute();
  const second = await entry();
  await expect(
    memory.database
      .insertInto("time_entry_running")
      .values({ time_entry_id: second.id, staff_member_id: staffMemberId })
      .execute(),
  ).rejects.toThrow("time_entry_running_staff_member_id_key");
  await expect(
    memory.database
      .insertInto("time_entry_end")
      .values({ time_entry_id: first.id, ended_at: new Date(first.created_at.getTime() - 1000) })
      .execute(),
  ).rejects.toThrow("a time entry ends after it starts");
  await memory.database
    .insertInto("time_entry_end")
    .values({ time_entry_id: first.id, ended_at: new Date(first.created_at.getTime() + 60_000) })
    .execute();
  expect(await memory.database.selectFrom("time_entry_running").selectAll().execute()).toEqual([]);
  await expect(
    memory.database
      .insertInto("time_entry_running")
      .values({ time_entry_id: first.id, staff_member_id: staffMemberId })
      .execute(),
  ).rejects.toThrow("not ended and not typed in");
  await expect(memory.database.deleteFrom("staff_member").where("id", "=", staffMemberId).execute()).rejects.toThrow(
    "time_entry_staff_member_id_fkey",
  );
});

test("an applied change order keeps the job's totals before and after it, once each", async () => {
  const { jobId } = await job();
  const { id: changeOrderId } = await memory.database
    .insertInto("change_order")
    .values({ job_id: jobId, number: 1 })
    .returning("id")
    .executeTakeFirstOrThrow();
  const { id: appliedId } = await memory.database
    .insertInto("change_order_applied")
    .values({ change_order_id: changeOrderId })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("change_order_applied_total_before")
    .values({ change_order_applied_id: appliedId, amount: 100 })
    .execute();
  await expect(
    memory.database
      .insertInto("change_order_applied_total_before")
      .values({ change_order_applied_id: appliedId, amount: 200 })
      .execute(),
  ).rejects.toThrow("unique");
  await expect(
    memory.database
      .insertInto("change_order_applied_total_after")
      .values({ change_order_applied_id: appliedId, amount: -1 })
      .execute(),
  ).rejects.toThrow("check");
});

test("finishing or canceling a task ends every time entry running on it, and only those", async () => {
  const { taskIds } = await job();
  const [finished, canceled, other] = taskIds as [string, string, string];
  const staff = async (name: string) =>
    (await memory.database.insertInto("staff_member").values({ name }).returning("id").executeTakeFirstOrThrow()).id;
  const [rosa, joana, rui] = [await staff("Rosa"), await staff("Joana"), await staff("Rui")];
  const start = async (taskId: string, staffMemberId: string, createdAt = new Date("2099-01-04T09:00:00Z")) => {
    const { id } = await memory.database
      .insertInto("time_entry")
      .values({ task_id: taskId, staff_member_id: staffMemberId, created_at: createdAt })
      .returning("id")
      .executeTakeFirstOrThrow();
    await memory.database
      .insertInto("time_entry_running")
      .values({ time_entry_id: id, staff_member_id: staffMemberId })
      .execute();
    return id;
  };
  const ends = async () =>
    Object.fromEntries(
      (
        await memory.database
          .selectFrom("time_entry_end")
          .innerJoin("time_entry", "time_entry.id", "time_entry_end.time_entry_id")
          .select(["time_entry_id", "ended_at"])
          .where("time_entry.task_id", "in", taskIds)
          .execute()
      ).map((row) => [row.time_entry_id, row.ended_at.toISOString()]),
    );
  // An entry started in the future (another clock) still ends after it starts.
  const rosaEntry = await start(finished, rosa);
  const joanaEntry = await start(finished, joana, new Date("2026-01-04T09:00:00Z"));
  const ruiEntry = await start(other, rui);
  await memory.database.insertInto("task_started").values({ task_id: finished }).execute();
  await memory.database
    .insertInto("task_finished")
    .values({ task_id: finished, created_at: new Date("2026-06-01T10:00:00Z") })
    .execute();
  expect(await ends()).toEqual({
    [rosaEntry]: "2099-01-04T09:00:00.001Z",
    [joanaEntry]: "2026-06-01T10:00:00.000Z",
  });
  const running = async () =>
    (await memory.database.selectFrom("time_entry_running").select("time_entry_id").execute()).map(
      ({ time_entry_id }) => time_entry_id,
    );
  expect(await running()).toEqual([ruiEntry]);
  const rosaAgain = await start(canceled, rosa, new Date("2026-01-05T09:00:00Z"));
  await memory.database.insertInto("task_canceled").values({ task_id: canceled }).execute();
  expect(Object.keys(await ends())).toContain(rosaAgain);
  expect(await running()).toEqual([ruiEntry]);
});

test("deleting an Account deletes only its links", async () => {
  const accountId = await memory.createAccount();
  const { taskIds } = await job();
  await memory.database.insertInto("task_assignee").values({ task_id: taskIds[0]!, account_id: accountId }).execute();
  await memory.deleteAccount(accountId);
  expect(
    await memory.database.selectFrom("task_assignee").selectAll().where("account_id", "=", accountId).execute(),
  ).toEqual([]);
  expect(await memory.database.selectFrom("task").select("id").where("id", "=", taskIds[0]!).execute()).toHaveLength(1);
});

/** A line of a quotation, frozen from an item. */
async function line(quotationId: string, itemId: string) {
  const { id } = await memory.database
    .insertInto("quotation_line")
    .values({
      quotation_id: quotationId,
      position: 0,
      item_id: itemId,
      description: "Sofá",
      quantity: 1,
      unit_amount: 100,
      gross_amount: 100,
      discount_amount: 0,
      job_discount_amount: 0,
      net_amount: 100,
      tax_rate_basis_points: 2300,
      tax_amount: 23,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return id;
}

test("a quotation line keeps exactly one unit, its item type's when it was frozen", async () => {
  const { jobId, itemId, itemTypeId } = await job();
  const lineId = await line(await quotation(jobId), itemId);
  const units = async () =>
    Promise.all(
      (["quotation_line_unit_piece", "quotation_line_unit_meter", "quotation_line_unit_square_meter"] as const).map(
        async (table) =>
          (await memory.database.selectFrom(table).select("id").where("quotation_line_id", "=", lineId).execute())
            .length,
      ),
    );
  expect(await units()).toEqual([1, 0, 0]);
  await run(async (transaction) => {
    await transaction.deleteFrom("item_type_unit_piece").where("item_type_id", "=", itemTypeId).execute();
    await transaction.insertInto("item_type_unit_meter").values({ item_type_id: itemTypeId }).execute();
  });
  expect(await units()).toEqual([1, 0, 0]);
  await expect(
    run((transaction) =>
      transaction.deleteFrom("quotation_line_unit_piece").where("quotation_line_id", "=", lineId).execute(),
    ),
  ).rejects.toThrow("quotation_line has 0 type rows (exactly-one)");
  await expect(
    run((transaction) =>
      transaction.insertInto("quotation_line_unit_meter").values({ quotation_line_id: lineId }).execute(),
    ),
  ).rejects.toThrow("quotation_line has 2 type rows (exactly-one)");
});

test("the unit migration gives the lines already frozen their item type's unit", async () => {
  const older = await createMemoryDatabase<WorkDatabase>();
  try {
    await sql`create schema account;
      create table account.account (id uuid primary key default uuidv7());
      create table account.role (id uuid primary key default uuidv7());
      create table account.application_account (id uuid primary key default uuidv7());
      create schema platform;
      select set_config('search_path', 'platform, public', false)`.execute(older.database);
    const [first, second, third] = createWorkMigrations();
    await migrate(older.database, [first!, second!], { table: WORK_MIGRATION_TABLE });
    await sql`insert into tax_rate (identifier, basis_points) values ('standard', 2300);
      insert into item_type (identifier, tax_rate_id) select 'fabric', id from tax_rate;
      insert into item_type_unit_square_meter (item_type_id) select id from item_type;
      insert into item_type_withdrawal_standard (item_type_id) select id from item_type;
      insert into job (client_party_id, number, title) values (uuidv7(), '1', 'Cortinas');
      insert into item (job_id, item_type_id, position, description, quantity)
        select job.id, item_type.id, 0, 'Tecido', 4 from job, item_type;
      insert into quotation (job_id, version, number, valid_until, net_amount, tax_amount, total_amount)
        select id, 1, 'Q-1', '2027-01-20', 100, 23, 123 from job;
      insert into quotation_line (quotation_id, position, item_id, description, quantity, unit_amount, gross_amount,
        discount_amount, job_discount_amount, net_amount, tax_rate_basis_points, tax_amount)
        select quotation.id, 0, item.id, 'Tecido', 4, 25, 100, 0, 0, 100, 2300, 23 from quotation, item`.execute(
      older.database,
    );
    expect(await migrate(older.database, [first!, second!, third!], { table: WORK_MIGRATION_TABLE })).toEqual([
      "0003-quotation-line-unit",
    ]);
    const { rows } = await sql<{ count: number }>`select count(*)::integer as count
      from quotation_line_unit_square_meter`.execute(older.database);
    expect(rows[0]!.count).toBe(1);
  } finally {
    await older.close();
  }
});
