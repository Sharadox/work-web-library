import type { Money } from "@sharadox/money-web-library/money/type";

/** The unit an item type's quantity is counted in. */
export type ItemUnit = "unit" | "meter" | "square-meter";

/** Which withdrawal case an item type falls under (made to measure, a service, or the standard 14 days). */
export type ItemWithdrawal = "excluded-personalized" | "service" | "standard";

/** A tax rate by identifier (`standard-23` → 2300 basis points). */
export interface TaxRateConfiguration {
  identifier: string;
  basisPoints: number;
}

/** A kind of task, the Roles performing it (their identifiers) and what it needs. */
export interface TaskTypeConfiguration {
  identifier: string;
  roles: string[];
  durationMinutes?: number;
  /** Done at the client's address: needs an appointment. */
  visit?: boolean;
  /** May be done for a quotation, before it is accepted (a measuring visit). */
  beforeAcceptance?: boolean;
  /** Its time counts as labor cost. */
  labor?: boolean;
  /** Waits for the payment that unblocks delivery. */
  gate?: "delivery";
}

/** One task an item of a type gets, by key, after the tasks named in `after` (keys of the same item type). */
export interface TaskTemplateConfiguration {
  key: string;
  taskType: string;
  after?: string[];
}

/** A kind of item: its base price, unit, tax rate (the default one when left out), withdrawal case and tasks. */
export interface ItemTypeConfiguration {
  identifier: string;
  basePrice?: Money;
  unit?: ItemUnit;
  taxRate?: string;
  withdrawal: ItemWithdrawal;
  tasks: TaskTemplateConfiguration[];
}

/** A job-level task (collection, delivery, installation), after every item is done or after other job tasks. */
export interface JobTaskConfiguration {
  key: string;
  taskType: string;
  after?: "items-done" | string[];
  optional: boolean;
}

/**
 * The part of a company's configuration the work keeps (the platform's `PlatformConfiguration` fields `taxRates`,
 * `taskTypes`, `itemTypes` and `jobTasks`, and the company's `defaultTaxRate`).
 */
export interface WorkConfiguration {
  taxRates: TaxRateConfiguration[];
  /** The tax rate of an item type that names none. */
  defaultTaxRate?: string;
  taskTypes: TaskTypeConfiguration[];
  itemTypes: ItemTypeConfiguration[];
  jobTasks: JobTaskConfiguration[];
}

/** The configuration tables whose rows can be kept after being left out. */
export type KeptTable = "tax_rate" | "task_type" | "item_type" | "task_template" | "job_task_template";

/** A row left out of the configuration but kept because other rows still need it (`item-type/key` for templates). */
export interface KeptRow {
  table: KeptTable;
  identifier: string;
}

/** What writing a configuration answers: the rows it couldn't delete, for the platform to mark retired. */
export interface WorkConfigurationWritten {
  kept: KeptRow[];
}

/** How `writeWorkConfiguration` reads the task types' Roles: each Role identifier's id in the account system. */
export interface WorkConfigurationWriteOptions {
  roleIds: Readonly<Record<string, string>>;
}
