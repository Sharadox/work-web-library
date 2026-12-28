import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  explainWorkRefusal,
  localeTag,
  say,
  STATE_TONES,
  WORK_WORDS,
  writeDay,
  writeMoney,
  writeQuantity,
  writeRate,
} from "@sharadox/work-web-library/work-words";

test("every word is in English and Portuguese, labels in Title Case", () => {
  const texts: { en: string; pt: string }[] = [];
  const walk = (value: unknown) => {
    if (value && typeof value === "object" && "en" in value && "pt" in value) texts.push(value as never);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(WORK_WORDS);
  for (const text of texts) {
    expect(text.en.length).toBeGreaterThan(0);
    expect(text.pt.length).toBeGreaterThan(0);
  }
  for (const group of [WORK_WORDS.taskState, WORK_WORDS.itemState, WORK_WORDS.jobState, WORK_WORDS.feed])
    for (const text of Object.values(group))
      if (!text.en.endsWith(".")) expect(text.pt[0]).toBe(text.pt[0]!.toUpperCase());
  expect(say(WORK_WORDS.feed.start, "pt")).toBe("Começar");
});

test("explains refusals, the unknown ones generically, and one already in words as it is", () => {
  expect(explainWorkRefusal({ reason: "task-blocked" }, "en")).toBe("This task is waiting for something else.");
  expect(explainWorkRefusal({ reason: "anything-else" }, "pt")).toBe("Não resultou. Tente novamente.");
  expect(explainWorkRefusal({ reason: "Confirme primeiro que é você." }, "pt")).toBe("Confirme primeiro que é você.");
});

test("every refusal of sending and answering quotations and approvals has its words", () => {
  const folder = fileURLToPath(new URL("..", import.meta.url));
  const reasons = new Set<string>([
    // The state machines' refusals (quotation-state, approval-state).
    "quotation-not-draft",
    "quotation-not-sent",
    "quotation-not-open",
    "quotation-not-expired",
    "approval-not-draft",
    "approval-not-sent",
    "approval-not-open",
  ]);
  for (const entry of readdirSync(folder))
    if (/^(quotation|approval)-/.test(entry) && existsSync(join(folder, entry, "index.ts")))
      for (const match of readFileSync(join(folder, entry, "index.ts"), "utf8").matchAll(
        /new WorkRefusal\(\s*"([a-z0-9-]+)"/g,
      ))
        reasons.add(match[1]!);
  expect(reasons.has("quotation-incomplete")).toBe(true);
  expect([...reasons].filter((reason) => !Object.hasOwn(WORK_WORDS.refusal, reason)).sort()).toEqual([]);
});

test("writes money, days, quantities and rates the locale's way", () => {
  expect(writeMoney({ amount: 123_456, currency: "EUR" }, "en")).toBe("€1,234.56");
  expect(writeMoney({ amount: 123_456, currency: "EUR" }, "pt")).toMatch(/^1\s?234,56\s€$/u);
  expect(writeDay("2027-01-04", "en")).toBe("4 January 2027");
  expect(writeDay("2027-01-04", "pt")).toBe("4 de janeiro de 2027");
  expect(writeQuantity("2.5", "meter", "pt")).toBe("2,5 m");
  expect(writeQuantity(1, "piece", "en")).toBe("1 pcs");
  expect(writeRate(2300, "en")).toBe("23%");
  expect(localeTag("pt")).toBe("pt-PT");
  expect(writeRate(600, "pt")).toMatch(/^6\s?%$/u);
});

test("every state has a tone", () => {
  expect(STATE_TONES.task.blocked).toBe("warning");
  expect(STATE_TONES.job.canceled).toBe("danger");
});

test("states on their way are told apart by tone: agreed, dated, being done, and waiting on the client", () => {
  const job = STATE_TONES.job;
  expect([job.quoted, job.accepted, job.booked, job["in-progress"]]).toEqual([
    "warning",
    "info",
    "planned",
    "progress",
  ]);
  expect([STATE_TONES.task.ready, STATE_TONES.task.started, STATE_TONES.task.scheduled]).toEqual([
    "info",
    "progress",
    "planned",
  ]);
  expect(STATE_TONES.item["in-progress"]).toBe("progress");
  expect(STATE_TONES.quotation.sent).toBe("warning");
});
