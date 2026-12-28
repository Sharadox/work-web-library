import type { WorkConfiguration } from "@sharadox/work-web-library/work-configuration-write/type";

/**
 * A small configuration for tests and examples: two tax rates, three task types (performed by the Roles `workshop`
 * and `installer`), a curtain with a base price and three ordered tasks, a service without one, and two job tasks.
 * Pass `roleIds` with both Roles when writing it.
 *
 * @example
 * await writeWorkConfiguration(database, EXAMPLE_WORK_CONFIGURATION, { roleIds: { workshop, installer } });
 */
export const EXAMPLE_WORK_CONFIGURATION: WorkConfiguration = {
  taxRates: [
    { identifier: "standard-23", basisPoints: 2300 },
    { identifier: "reduced-6", basisPoints: 600 },
  ],
  defaultTaxRate: "standard-23",
  taskTypes: [
    { identifier: "cut", roles: ["workshop"], durationMinutes: 120, labor: true },
    { identifier: "sew", roles: ["workshop"], durationMinutes: 480, labor: true },
    {
      identifier: "install",
      roles: ["installer"],
      durationMinutes: 240,
      visit: true,
      beforeAcceptance: true,
      labor: true,
      gate: "delivery",
    },
  ],
  itemTypes: [
    {
      identifier: "curtain",
      basePrice: { amount: 12_000, currency: "EUR" },
      unit: "meter",
      withdrawal: "excluded-personalized",
      tasks: [
        { key: "cut", taskType: "cut" },
        { key: "sew", taskType: "sew", after: ["cut"] },
        { key: "check", taskType: "sew", after: ["sew"] },
      ],
    },
    { identifier: "service", unit: "unit", taxRate: "reduced-6", withdrawal: "service", tasks: [] },
  ],
  jobTasks: [
    { key: "installation", taskType: "install", after: "items-done", optional: false },
    { key: "revisit", taskType: "install", after: ["installation"], optional: true },
  ],
};
