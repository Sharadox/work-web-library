import type { ChangeOrderApplyOptions } from "@sharadox/work-web-library/change-order/type";
import type { JobOperationOptions } from "@sharadox/work-web-library/job-operation/type";
import type { QuotationOperationOptions } from "@sharadox/work-web-library/quotation-operation/type";
import type { TaskOperationOptions } from "@sharadox/work-web-library/task-operation/type";

/** What every work operation needs at once: the job, quotation, task, approval and time operations' options. */
export interface WorkOperationsOptions
  extends
    JobOperationOptions,
    QuotationOperationOptions,
    TaskOperationOptions,
    Pick<ChangeOrderApplyOptions, "onApplied"> {}
