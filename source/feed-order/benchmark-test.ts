import { expect, test } from "vitest";
import { selectFeed } from "@sharadox/work-web-library/feed-order";
import type { FeedTask } from "@sharadox/work-web-library/feed-order/type";

const STATES = ["ready", "started", "blocked", "scheduled", "on-hold"] as const;
const ROLES = ["role-sewer", "role-upholsterer", "role-fitter", "role-measurer"];
const ACCOUNTS = Array.from({ length: 50 }, (_, index) => `account-${index}`);
const TASKS: FeedTask[] = Array.from({ length: 2000 }, (_, index) => ({
  id: `task-${String(index).padStart(4, "0")}`,
  jobId: `job-${index % 200}`,
  jobNumber: `LPD-2027-${String(index % 200).padStart(4, "0")}`,
  clientId: `client-${index % 150}`,
  itemId: index % 5 === 0 ? null : `item-${index % 600}`,
  itemPosition: index % 5 === 0 ? null : index % 7,
  position: index % 11,
  taskTypeId: `type-${index % 4}`,
  roleIds: [ROLES[index % 4] as string],
  assigneeIds: index % 3 === 0 ? [ACCOUNTS[index % 50] as string] : [],
  state: STATES[index % 5] as FeedTask["state"],
  jobPriority: index % 13 === 0 ? 1 : 0,
  taskPriority: (index % 9) - 4,
  deadline: index % 4 === 0 ? `2027-01-${String((index % 28) + 1).padStart(2, "0")}` : null,
  acceptedAt: new Date(Date.UTC(2026, 10, 1) + (index % 200) * 3_600_000),
  sentAt: null,
  jobCreatedAt: new Date(Date.UTC(2026, 9, 1)),
  availableOn: index % 5 === 3 ? `2027-01-${String((index % 20) + 5).padStart(2, "0")}` : null,
  blockers: index % 5 === 2 ? [{ kind: "material", subjectId: null, expectedOn: index % 2 ? "2027-01-09" : null }] : [],
  beforeAcceptance: false,
  jobAccepted: index % 17 !== 0,
}));

test("a person's feed from 2,000 open tasks and 50 accounts takes well under 20 milliseconds", async ({ bench }) => {
  const result = await bench("feed", () =>
    selectFeed(TASKS, {
      accountId: "account-7",
      roleIds: ["role-sewer", "role-fitter"],
      today: "2027-01-04",
      deadlineWindowDays: 7,
      showUpcomingDays: 14,
    }),
  ).run();
  expect(result.latency.mean).toBeLessThan(20);
});
