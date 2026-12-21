/** How `createTestApprovalJob` makes its job. */
export interface TestApprovalJobOptions {
  /** Whether its quotation is accepted (true by default). */
  accepted?: boolean;
  /** Whether the job is canceled (false by default). */
  canceled?: boolean;
}

/** The rows `createTestApprovalJob` made. */
export interface TestApprovalJob {
  jobId: string;
  /** Two items: 2 × €50.00 and 1 × €30.00. */
  itemIds: [string, string];
  /** One task for each item. */
  taskIds: [string, string];
  /** A job-level task. */
  jobTaskId: string;
  /** An item type with a base price of €100.00 at 23%. */
  itemTypeId: string;
  /** An item type without a base price. */
  unpricedItemTypeId: string;
  taxRateId: string;
  taskTypeId: string;
}
