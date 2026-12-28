import { expect, test } from "vitest";
import { JOB_STATES, readJobState } from "@sharadox/work-web-library/job-state";

const NONE = {
  canceled: false,
  closed: false,
  delivered: false,
  quotationAccepted: false,
  quotationSent: false,
  taskStarted: false,
  startOn: null,
  today: "2027-01-04",
};

test("the first rule that holds decides", () => {
  const all = { ...NONE, canceled: true, closed: true, delivered: true, quotationAccepted: true, taskStarted: true };
  expect(readJobState(all)).toBe("canceled");
  expect(readJobState({ ...all, canceled: false })).toBe("closed");
  expect(readJobState({ ...all, canceled: false, closed: false })).toBe("delivered");
  expect(readJobState({ ...NONE, quotationAccepted: true, taskStarted: true, startOn: "2027-02-01" })).toBe(
    "in-progress",
  );
  expect(readJobState({ ...NONE, quotationAccepted: true })).toBe("accepted");
  expect(readJobState({ ...NONE, quotationSent: true })).toBe("quoted");
  expect(readJobState(NONE)).toBe("draft");
  expect(readJobState({ ...NONE, taskStarted: true })).toBe("draft");
});

test("an accepted job is booked only while its start is after today", () => {
  const accepted = { ...NONE, quotationAccepted: true };
  expect(readJobState({ ...accepted, startOn: "2027-01-05" })).toBe("booked");
  expect(readJobState({ ...accepted, startOn: "2027-01-04" })).toBe("accepted");
  expect(readJobState({ ...NONE, quotationSent: true, startOn: "2027-01-05" })).toBe("quoted");
  expect(JOB_STATES).toHaveLength(8);
});
