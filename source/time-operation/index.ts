import { z } from "zod";
import { readAccountStaffMember } from "@sharadox/work-web-library/account-staff-member-read";
import { listHourlyCosts } from "@sharadox/work-web-library/hourly-cost-list";
import { setHourlyCost } from "@sharadox/work-web-library/hourly-cost-set";
import { readJobLabor } from "@sharadox/work-web-library/job-labor-read";
import { requireCallerAccount } from "@sharadox/work-web-library/operation-context";
import { readRunningTimeEntry } from "@sharadox/work-web-library/running-time-entry-read";
import { STAFF_MEMBER_NAME_MAXIMUM_LENGTH } from "@sharadox/work-web-library/staff-member";
import { createStaffMember } from "@sharadox/work-web-library/staff-member-create";
import { linkStaffMember } from "@sharadox/work-web-library/staff-member-link";
import { listStaffMembers } from "@sharadox/work-web-library/staff-member-list";
import { readStaffMember } from "@sharadox/work-web-library/staff-member-read";
import { unlinkStaffMember } from "@sharadox/work-web-library/staff-member-unlink";
import { updateStaffMember } from "@sharadox/work-web-library/staff-member-update";
import { readTimeByPerson } from "@sharadox/work-web-library/time-by-person-read";
import { TIME_ENTRY_MINUTES_MAXIMUM } from "@sharadox/work-web-library/time-entry";
import { createManualTimeEntry } from "@sharadox/work-web-library/time-entry-create";
import { deleteTimeEntry } from "@sharadox/work-web-library/time-entry-delete";
import { listTimeEntries } from "@sharadox/work-web-library/time-entry-list";
import { startTimeEntry } from "@sharadox/work-web-library/time-entry-start";
import { stopTimeEntry } from "@sharadox/work-web-library/time-entry-stop";
import { updateTimeEntry } from "@sharadox/work-web-library/time-entry-update";
import { declareOperation } from "@sharadox/work-web-library/work-operation";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";

const id = z.uuid();
const day = z.iso.date();
const instant = z.iso.datetime({ offset: true }).pipe(z.coerce.date());
const minutes = z.number().int().min(1).max(TIME_ENTRY_MINUTES_MAXIMUM);
const name = z.string().max(STAFF_MEMBER_NAME_MAXIMUM_LENGTH * 2);
const money = z.object({ amount: z.number().int(), currency: z.string() });

const timeEntry = z.object({
  id,
  taskId: id,
  jobId: id,
  staffMemberId: id,
  staffMemberName: z.string(),
  startedAt: z.date(),
  endedAt: z.date().nullable(),
  minutes: z.number().int(),
  running: z.boolean(),
  manual: z.boolean(),
  labor: z.boolean(),
});
const staffMember = z.object({ id, name: z.string(), accountId: id.nullable(), createdAt: z.date() });
const hourlyCost = z.object({ id, staffMemberId: id, amount: money, effectiveFrom: day });
const costLine = z.object({
  staffMemberId: id,
  staffMemberName: z.string(),
  minutes: z.number().int(),
  cost: money,
  uncostedMinutes: z.number().int(),
});

/**
 * The time and staff operations, each declared once for an application's operation registry (its API routes, server
 * actions, OpenAPI and `llms.txt`): `time-entry-start`, `time-entry-stop`, `time-entry-create`, `time-entry-update`,
 * `time-entry-delete`, `time-entry-list`, `time-entry-running-read` (the caller's own timer: their Account comes from
 * the trusted context) (the `time-entry` Action; a person's own entries need only
 * `assigned-task:write`, which the application checks with `readAccountStaffMember`), `staff-list`, `staff-read`,
 * `staff-create`, `staff-update`, `staff-link`, `staff-unlink`, `staff-hourly-cost-set` (the `staff` Action, which
 * has only read and write), `report-time-read` and `job-labor-read` (the `report` Action). Each names the way it
 * needs; the application checks it, parses the input with `input`, and answers a `WorkRefusal` as a refusal.
 *
 * @example
 * const operations = createTimeOperations(options);
 * const start = operations["time-entry-start"];
 * const answer = await start.run(database, start.input.parse(body)); // { timeEntryId }
 */
export function createTimeOperations(options: WorkOptions) {
  return {
    "time-entry-start": declareOperation({
      name: "time-entry-start",
      way: "create",
      description:
        "Starts a staff member's timer on a task (refused when one is already running, or the task is finished or canceled). Finishing or canceling the task stops it.",
      input: z.object({ taskId: id, staffMemberId: id }),
      output: z.object({ timeEntryId: id }),
      run: async (database, input) => ({ timeEntryId: await startTimeEntry(database, input, options) }),
    }),
    "time-entry-stop": declareOperation({
      name: "time-entry-stop",
      way: "write",
      description: "Stops a staff member's running timer now and answers the ended time entry with its minutes.",
      input: z.object({ staffMemberId: id }),
      output: timeEntry,
      run: (database, input) => stopTimeEntry(database, input, options),
    }),
    "time-entry-create": declareOperation({
      name: "time-entry-create",
      way: "create",
      description:
        "Types in time worked afterwards on a task: its start and its whole minutes (1 to 1440), ending no later than now.",
      input: z.object({ taskId: id, staffMemberId: id, startedAt: instant, minutes }),
      output: z.object({ timeEntryId: id }),
      run: async (database, input) => ({ timeEntryId: await createManualTimeEntry(database, input, options) }),
    }),
    "time-entry-update": declareOperation({
      name: "time-entry-update",
      way: "write",
      description:
        "Corrects a time entry: the start and minutes of one typed in, or the end of a timed one that ended. Anything left out stays.",
      input: z.object({
        timeEntryId: id,
        startedAt: instant.optional(),
        minutes: minutes.optional(),
        endedAt: instant.optional(),
      }),
      output: z.null(),
      run: async (database, input) => {
        await updateTimeEntry(database, input, options);
        return null;
      },
    }),
    "time-entry-delete": declareOperation({
      name: "time-entry-delete",
      way: "delete",
      description: "Deletes a time entry, a running one included.",
      input: z.object({ timeEntryId: id }),
      output: z.null(),
      run: async (database, { timeEntryId }) => {
        await deleteTimeEntry(database, timeEntryId);
        return null;
      },
    }),
    "time-entry-list": declareOperation({
      name: "time-entry-list",
      way: "read",
      description:
        "Lists time entries of a task, a job or a staff member, optionally only those starting on the days from and to (inclusive, in the company's time zone), the latest first, each with its minutes (up to now while running).",
      input: z
        .object({
          taskId: id.optional(),
          jobId: id.optional(),
          staffMemberId: id.optional(),
          from: day.optional(),
          to: day.optional(),
        })
        .refine((filter) => Object.values(filter).some((value) => value !== undefined), "give at least one filter"),
      output: z.object({ items: z.array(timeEntry) }),
      run: async (database, input) => ({ items: await listTimeEntries(database, input, options) }),
    }),
    "time-entry-running-read": declareOperation({
      name: "time-entry-running-read",
      way: "read",
      description:
        "Reads the caller's running time entry for the timer bar (the staff member linked to the caller's Account), or null when they have none running or are no staff member.",
      input: z.object({}),
      output: timeEntry.nullable(),
      run: async (database, _input, context) => {
        const staffMember = await readAccountStaffMember(database, requireCallerAccount(context));
        return staffMember ? readRunningTimeEntry(database, staffMember.id, options) : null;
      },
    }),
    "staff-list": declareOperation({
      name: "staff-list",
      way: "read",
      description: "Lists every staff member, in alphabetical order, with the Account each is linked to.",
      input: z.object({}),
      output: z.object({ items: z.array(staffMember) }),
      run: async (database) => ({ items: await listStaffMembers(database) }),
    }),
    "staff-read": declareOperation({
      name: "staff-read",
      way: "read",
      description: "Reads one staff member with its linked Account and its hourly costs, the oldest first.",
      input: z.object({ staffMemberId: id }),
      output: staffMember.extend({ hourlyCosts: z.array(hourlyCost) }),
      run: async (database, { staffMemberId }) => {
        const found = await readStaffMember(database, staffMemberId);
        if (!found) throw new WorkRefusal("staff-member-missing");
        return { ...found, hourlyCosts: await listHourlyCosts(database, staffMemberId, options) };
      },
    }),
    "staff-create": declareOperation({
      name: "staff-create",
      way: "write",
      description:
        "Creates a staff member, with the Name of the Account it is linked to (or a typed name, for someone without one).",
      input: z.object({ name, accountId: id.optional() }),
      output: z.object({ staffMemberId: id }),
      run: async (database, input) => ({ staffMemberId: await createStaffMember(database, input) }),
    }),
    "staff-update": declareOperation({
      name: "staff-update",
      way: "write",
      description: "Renames a staff member (done whenever a linked Account's Name changes).",
      input: z.object({ staffMemberId: id, name }),
      output: z.null(),
      run: async (database, input) => {
        await updateStaffMember(database, input);
        return null;
      },
    }),
    "staff-link": declareOperation({
      name: "staff-link",
      way: "write",
      description: "Links a staff member to an Account, so the person signed in as it records their own time.",
      input: z.object({ staffMemberId: id, accountId: id }),
      output: z.null(),
      run: async (database, input) => {
        await linkStaffMember(database, input);
        return null;
      },
    }),
    "staff-unlink": declareOperation({
      name: "staff-unlink",
      way: "write",
      description: "Unlinks a staff member from its Account, keeping its name and its time for labor history.",
      input: z.object({ staffMemberId: id }),
      output: z.null(),
      run: async (database, { staffMemberId }) => {
        await unlinkStaffMember(database, staffMemberId);
        return null;
      },
    }),
    "staff-hourly-cost-set": declareOperation({
      name: "staff-hourly-cost-set",
      way: "write",
      description:
        "Sets what an hour of a staff member costs, in minor units, from a day on (replacing the one of that day): labor is costed at the one effective on each entry's day.",
      input: z.object({ staffMemberId: id, amount: z.number().int().min(0), effectiveFrom: day }),
      output: z.null(),
      run: async (database, input) => {
        await setHourlyCost(database, input);
        return null;
      },
    }),
    "report-time-read": declareOperation({
      name: "report-time-read",
      way: "read",
      description:
        "The Time per Person report: each staff member's minutes starting on the days from and to (inclusive), the part on labor, what every minute cost and what the labor part cost (the labor Profit per Job counts), each person's cost rounded once from minutes × hourly cost ÷ 60; minutes without a known hourly cost are counted apart.",
      input: z.object({ from: day, to: day }),
      output: z.object({
        from: day,
        to: day,
        staffMembers: z.array(costLine.extend({ laborMinutes: z.number().int(), laborCost: money })),
        minutes: z.number().int(),
        laborMinutes: z.number().int(),
        cost: money,
        laborCost: money,
        uncostedMinutes: z.number().int(),
      }),
      run: (database, input) => readTimeByPerson(database, input, options),
    }),
    "job-labor-read": declareOperation({
      name: "job-labor-read",
      way: "read",
      description:
        "A job's labor, for Profit per Job: the minutes on its labor tasks per staff member and in total, and their cost at the hourly cost of each entry's day; minutes without a known hourly cost are counted apart.",
      input: z.object({ jobId: id }),
      output: z.object({
        jobId: id,
        staffMembers: z.array(costLine),
        minutes: z.number().int(),
        cost: money,
        uncostedMinutes: z.number().int(),
      }),
      run: (database, { jobId }) => readJobLabor(database, jobId, options),
    }),
  };
}
