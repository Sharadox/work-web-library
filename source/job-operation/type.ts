import type { WorkOptions } from "@sharadox/work-web-library/work/type";

/** What the job operations need: the company's work options, and its Roles' ids for the configuration's task types. */
export interface JobOperationOptions extends WorkOptions {
  /** Each Role identifier's id in the account system (`configuration-update` names Roles by identifier). */
  roleIds?: Readonly<Record<string, string>>;
}
