import type { ColumnType, Generated } from "kysely";

/** The four audit columns every table has, kept by the audit trigger. */
export interface AuditColumns {
  created_at: ColumnType<Date, Date | string | undefined, never>;
  created_by: ColumnType<string | null, string | null | undefined, never>;
  last_updated_at: ColumnType<Date | null, never, never>;
  last_updated_by: ColumnType<string | null, never, never>;
}

/** A row's own id: a UUIDv7 the database makes unless given. */
export interface Row extends AuditColumns {
  id: Generated<string>;
}

/** A date column: written `yyyy-mm-dd`; read it with `to_char(…, 'YYYY-MM-DD')` (drivers differ). */
export type DateColumn = ColumnType<Date | string, string, string>;

/** An amount in minor units, Postgres `bigint`: read as text or a number depending on the driver (`Number()` it). */
export type AmountColumn = ColumnType<string | number, number | string, number | string>;

/** A quantity, `numeric(12, 3)`: read as text, written as a number or text. */
export type QuantityColumn = ColumnType<string | number, number | string, number | string>;

/** A configuration row with its kebab-case identifier. */
export interface IdentifiedTable extends Row {
  identifier: string;
}

/** Presence tables holding only the thing they mark. */
export interface TaskTypeMark extends Row {
  task_type_id: string;
}
export interface ItemTypeMark extends Row {
  item_type_id: string;
}
export interface JobTaskTemplateMark extends Row {
  job_task_template_id: string;
}
export interface JobMark extends Row {
  job_id: string;
}
export interface ItemMark extends Row {
  item_id: string;
}
export interface DiscountMark extends Row {
  discount_id: string;
}
export interface QuotationMark extends Row {
  quotation_id: string;
}
export interface QuotationLineMark extends Row {
  quotation_line_id: string;
}
export interface QuotationAcceptedMark extends Row {
  quotation_accepted_id: string;
}
export interface TaskMark extends Row {
  task_id: string;
}
export interface ApprovalMark extends Row {
  approval_id: string;
}
export interface ChangeOrderMark extends Row {
  change_order_id: string;
}
export interface ChangeOrderAppliedTotalTable extends Row {
  change_order_applied_id: string;
  amount: AmountColumn;
}
export interface TimeEntryMark extends Row {
  time_entry_id: string;
}

/** Who a proof names, copied at that moment. */
export interface PersonCopy {
  name: string;
  identifier: string;
  email: string;
}

export interface TaxRateTable extends IdentifiedTable {
  basis_points: number;
}
export interface TaskTypeRoleTable extends TaskTypeMark {
  role_id: string;
}
export interface TaskTypeDurationTable extends TaskTypeMark {
  minutes: number;
}
export interface ItemTypeTable extends IdentifiedTable {
  tax_rate_id: string;
}
export interface ItemTypeBasePriceTable extends ItemTypeMark {
  amount: AmountColumn;
}
export interface TaskTemplateTable extends Row {
  item_type_id: string;
  key: string;
  task_type_id: string;
  position: number;
}
export interface TaskTemplateDependencyTable extends Row {
  item_type_id: string;
  task_template_id: string;
  required_task_template_id: string;
}
export interface JobTaskTemplateTable extends Row {
  key: string;
  task_type_id: string;
  position: number;
}
export interface JobTaskTemplateDependencyTable extends JobTaskTemplateMark {
  required_job_task_template_id: string;
}
export interface TermsVersionTable extends IdentifiedTable {
  locale_identifier: string;
  sha_256: string;
  file_id: string;
}
export interface SequenceTable extends IdentifiedTable {
  last_value: AmountColumn;
}
export interface StaffMemberTable extends Row {
  name: string;
}
export interface StaffMemberAccountTable extends Row {
  staff_member_id: string;
  account_id: string;
}
export interface StaffMemberHourlyCostTable extends Row {
  staff_member_id: string;
  amount: AmountColumn;
  effective_from: DateColumn;
}

export interface JobTable extends Row {
  client_party_id: string;
  number: string;
  title: string;
}
export interface JobNoteTable extends JobMark {
  text: string;
}
export interface JobAddressTable extends JobMark {
  address_id: string;
}
export interface JobPriorityTable extends JobMark {
  value: number;
}
export interface JobStartTable extends JobMark {
  starts_on: DateColumn;
}
export interface JobDeadlineTable extends JobMark {
  due_on: DateColumn;
}
export interface JobFinishEstimateManualTable extends JobMark {
  finish_on: DateColumn;
}
export interface JobCanceledTable extends JobMark {
  reason_text: string;
}

export interface ItemTable extends JobMark {
  item_type_id: string;
  position: number;
  description: string;
  quantity: QuantityColumn;
}
export interface ItemPriceTable extends ItemMark {
  unit_amount: AmountColumn;
  tax_rate_id: string;
}
export interface ItemLabelTable extends ItemMark {
  code: string;
}
export interface DiscountTable extends Row {
  description: string;
}
export interface DiscountItemTable extends DiscountMark {
  item_id: string;
}
export interface DiscountJobTable extends DiscountMark {
  job_id: string;
}
export interface DiscountPercentageTable extends DiscountMark {
  basis_points: number;
}
export interface DiscountAmountTable extends DiscountMark {
  amount: AmountColumn;
}

export interface QuotationTable extends JobMark {
  version: number;
  number: string;
  valid_until: DateColumn;
  net_amount: AmountColumn;
  tax_amount: AmountColumn;
  total_amount: AmountColumn;
}
export interface QuotationTaxTable extends QuotationMark {
  basis_points: number;
  net_amount: AmountColumn;
  tax_amount: AmountColumn;
}
export interface QuotationLineTable extends QuotationMark {
  position: number;
  item_id: string;
  description: string;
  quantity: QuantityColumn;
  unit_amount: AmountColumn;
  gross_amount: AmountColumn;
  discount_amount: AmountColumn;
  job_discount_amount: AmountColumn;
  net_amount: AmountColumn;
  tax_rate_basis_points: number;
  tax_amount: AmountColumn;
}
export interface QuotationLineDiscountTable extends Row {
  quotation_line_id: string;
  position: number;
  description: string;
  amount: AmountColumn;
}
export interface QuotationDiscountTable extends QuotationMark {
  position: number;
  description: string;
  amount: AmountColumn;
}
export interface QuotationFileTable extends QuotationMark {
  file_id: string;
  sha_256: string;
}
export interface QuotationTermsTable extends QuotationMark {
  terms_version_id: string;
}
export interface QuotationViewedTable extends QuotationMark {
  ip_hash: string;
}
export interface QuotationAcceptedTable extends QuotationMark {
  typed_name: string;
  ip_address: string;
  user_agent: string;
  terms_sha_256: string;
  pdf_sha_256: string;
}
export interface QuotationAcceptedByTable extends QuotationAcceptedMark, PersonCopy {}
export interface QuotationAcceptedAccountTable extends QuotationAcceptedMark {
  account_id: string;
}
export interface QuotationDeclinedReasonTable extends Row {
  quotation_declined_id: string;
  reason_text: string;
}

export interface TaskTable extends Row {
  task_type_id: string;
  position: number;
}
export interface TaskItemTable extends TaskMark {
  item_id: string;
}
export interface TaskJobTable extends TaskMark {
  job_id: string;
}
export interface TaskNoteTable extends TaskMark {
  text: string;
}
export interface TaskTemplateOriginTable extends TaskMark {
  task_template_id: string;
}
export interface TaskJobTemplateOriginTable extends TaskMark {
  job_task_template_id: string;
}
export interface TaskDependencyTable extends TaskMark {
  required_task_id: string;
}
export interface TaskPriorityTable extends TaskMark {
  value: number;
}
export interface TaskStartTable extends TaskMark {
  starts_on: DateColumn;
}
export interface TaskDeadlineTable extends TaskMark {
  due_on: DateColumn;
}
export interface TaskAssigneeTable extends TaskMark {
  account_id: string;
}
export interface TaskReasonTable extends TaskMark {
  reason_text: string;
}

export interface ApprovalTable extends JobMark {
  title: string;
}
export interface ApprovalDescriptionTable extends ApprovalMark {
  text: string;
}
export interface ApprovalItemTable extends ApprovalMark {
  item_id: string;
}
export interface ApprovalBlocksTaskTable extends ApprovalMark {
  task_id: string;
}
export interface ApprovalApprovedTable extends ApprovalMark {
  ip_address: string;
  user_agent: string;
}
export interface ApprovalApprovedMark extends Row {
  approval_approved_id: string;
}
export interface ApprovalApprovedByTable extends ApprovalApprovedMark, PersonCopy {}
export interface ApprovalApprovedAccountTable extends ApprovalApprovedMark {
  account_id: string;
}
export interface ApprovalRejectedTable extends ApprovalMark {
  comment_text: string;
}
export interface ChangeOrderTable extends JobMark {
  number: number;
}
export interface ChangeOrderApprovalTable extends ChangeOrderMark {
  approval_id: string;
}
export interface ChangeOrderItemTable extends ChangeOrderMark {
  item_id: string;
}
export interface ChangeOrderPriceChangedTable extends ChangeOrderItemTable {
  unit_amount_before: AmountColumn;
  unit_amount_after: AmountColumn;
}

export interface TimeEntryTable extends TaskMark {
  staff_member_id: string;
}
export interface TimeEntryEndTable extends TimeEntryMark {
  ended_at: ColumnType<Date, Date | string, Date | string>;
}
export interface TimeEntryRunningTable extends TimeEntryMark {
  staff_member_id: string;
}
export interface TimeEntryManualTable extends TimeEntryMark {
  started_at: ColumnType<Date, Date | string, Date | string>;
  minutes: number;
}

/** Every work table, as Kysely sees the schema (with the schema first in the search path). */
export interface WorkDatabase {
  tax_rate: TaxRateTable;
  task_type: IdentifiedTable;
  task_type_role: TaskTypeRoleTable;
  task_type_duration: TaskTypeDurationTable;
  task_type_visit: TaskTypeMark;
  task_type_before_acceptance: TaskTypeMark;
  task_type_labor: TaskTypeMark;
  task_type_gate_delivery: TaskTypeMark;
  item_type: ItemTypeTable;
  item_type_base_price: ItemTypeBasePriceTable;
  item_type_unit_piece: ItemTypeMark;
  item_type_unit_meter: ItemTypeMark;
  item_type_unit_square_meter: ItemTypeMark;
  item_type_withdrawal_excluded: ItemTypeMark;
  item_type_withdrawal_service: ItemTypeMark;
  item_type_withdrawal_standard: ItemTypeMark;
  task_template: TaskTemplateTable;
  task_template_dependency: TaskTemplateDependencyTable;
  job_task_template: JobTaskTemplateTable;
  job_task_template_after_items: JobTaskTemplateMark;
  job_task_template_dependency: JobTaskTemplateDependencyTable;
  job_task_template_optional: JobTaskTemplateMark;
  terms_version: TermsVersionTable;
  sequence: SequenceTable;
  staff_member: StaffMemberTable;
  staff_member_account: StaffMemberAccountTable;
  staff_member_hourly_cost: StaffMemberHourlyCostTable;
  job: JobTable;
  job_note: JobNoteTable;
  job_address: JobAddressTable;
  job_priority: JobPriorityTable;
  job_start: JobStartTable;
  job_deadline: JobDeadlineTable;
  job_finish_estimate_manual: JobFinishEstimateManualTable;
  job_canceled: JobCanceledTable;
  job_delivered: JobMark;
  job_closed: JobMark;
  item: ItemTable;
  item_price: ItemPriceTable;
  item_price_manual: ItemMark;
  item_canceled: ItemMark;
  item_label: ItemLabelTable;
  discount: DiscountTable;
  discount_item: DiscountItemTable;
  discount_job: DiscountJobTable;
  discount_percentage: DiscountPercentageTable;
  discount_amount: DiscountAmountTable;
  quotation: QuotationTable;
  quotation_tax: QuotationTaxTable;
  quotation_line: QuotationLineTable;
  quotation_line_discount: QuotationLineDiscountTable;
  quotation_line_unit_piece: QuotationLineMark;
  quotation_line_unit_meter: QuotationLineMark;
  quotation_line_unit_square_meter: QuotationLineMark;
  quotation_discount: QuotationDiscountTable;
  quotation_file: QuotationFileTable;
  quotation_terms: QuotationTermsTable;
  quotation_sent: QuotationMark;
  quotation_viewed: QuotationViewedTable;
  quotation_accepted: QuotationAcceptedTable;
  quotation_accepted_by: QuotationAcceptedByTable;
  quotation_accepted_account: QuotationAcceptedAccountTable;
  quotation_accepted_early_start: QuotationAcceptedMark;
  quotation_declined: QuotationMark;
  quotation_declined_reason: QuotationDeclinedReasonTable;
  quotation_withdrawn: QuotationMark;
  quotation_expired: QuotationMark;
  task: TaskTable;
  task_item: TaskItemTable;
  task_job: TaskJobTable;
  task_after_items: TaskMark;
  task_note: TaskNoteTable;
  task_template_origin: TaskTemplateOriginTable;
  task_job_template_origin: TaskJobTemplateOriginTable;
  task_dependency: TaskDependencyTable;
  task_priority: TaskPriorityTable;
  task_start: TaskStartTable;
  task_deadline: TaskDeadlineTable;
  task_assignee: TaskAssigneeTable;
  task_hold: TaskReasonTable;
  task_started: TaskMark;
  task_finished: TaskMark;
  task_canceled: TaskMark;
  task_reopened: TaskReasonTable;
  task_open: TaskMark;
  approval: ApprovalTable;
  approval_description: ApprovalDescriptionTable;
  approval_item: ApprovalItemTable;
  approval_material: ApprovalMark;
  approval_sample: ApprovalMark;
  approval_design: ApprovalMark;
  approval_change_order: ApprovalMark;
  approval_blocks_task: ApprovalBlocksTaskTable;
  approval_sent: ApprovalMark;
  approval_approved: ApprovalApprovedTable;
  approval_approved_by: ApprovalApprovedByTable;
  approval_approved_account: ApprovalApprovedAccountTable;
  approval_rejected: ApprovalRejectedTable;
  approval_withdrawn: ApprovalMark;
  change_order: ChangeOrderTable;
  change_order_approval: ChangeOrderApprovalTable;
  change_order_item_added: ChangeOrderItemTable;
  change_order_item_removed: ChangeOrderItemTable;
  change_order_price_changed: ChangeOrderPriceChangedTable;
  item_pending_change: ItemMark & { change_order_id: string };
  change_order_applied: ChangeOrderMark;
  change_order_applied_total_before: ChangeOrderAppliedTotalTable;
  change_order_applied_total_after: ChangeOrderAppliedTotalTable;
  time_entry: TimeEntryTable;
  time_entry_end: TimeEntryEndTable;
  time_entry_running: TimeEntryRunningTable;
  time_entry_manual: TimeEntryManualTable;
}
