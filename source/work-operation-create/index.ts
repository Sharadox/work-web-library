import { createApprovalOperations } from "@sharadox/work-web-library/approval-operation";
import { createJobOperations } from "@sharadox/work-web-library/job-operation";
import { createQuotationOperations } from "@sharadox/work-web-library/quotation-operation";
import { createTaskOperations } from "@sharadox/work-web-library/task-operation";
import { createTimeOperations } from "@sharadox/work-web-library/time-operation";
import type { WorkOperationsOptions } from "@sharadox/work-web-library/work-operation-create/type";

/**
 * Every work operation in one registry, for an application's API routes, server actions, OpenAPI and `llms.txt`: the
 * job and configuration operations (`createJobOperations`), the quotations' (`createQuotationOperations`), the tasks'
 * and the feed's (`createTaskOperations`), the approvals' and change orders' (`createApprovalOperations`) and the
 * time and staff ones (`createTimeOperations`), each under its own name (no two share one). Each runs with the
 * database, its parsed input and the trusted context (`createOperationContext`, filled from the session and the
 * request; who calls is never input).
 *
 * @example
 * const operations = createWorkOperations({ ...workOptions, ...feedOptions, readWorkers, roleIds, onAccepted, onApplied });
 * const operation = operations[name];
 * const answer = await operation.run(database, operation.input.parse(body), createOperationContext(session));
 */
export function createWorkOperations(options: WorkOperationsOptions) {
  return {
    ...createJobOperations(options),
    ...createQuotationOperations(options),
    ...createTaskOperations(options),
    ...createApprovalOperations(options),
    ...createTimeOperations(options),
  };
}
