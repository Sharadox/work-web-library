import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type { CallerProof, OperationContext } from "@sharadox/work-web-library/operation-context/type";

/**
 * A trusted context, naming nobody unless told: the application fills it from the session and the request.
 *
 * @example
 * const context = createOperationContext({ accountId: session.accountId, roleIds: session.roleIds });
 */
export function createOperationContext(known: Partial<OperationContext> = {}): OperationContext {
  return { accountId: null, roleIds: [], person: null, ipAddress: null, userAgent: null, ...known };
}

/**
 * The caller's Account, for an operation acting for them (their feed, "Put First", their timer); refuses
 * `caller-missing` when the context names none.
 *
 * @example
 * const accountId = requireCallerAccount(context);
 */
export function requireCallerAccount(context: OperationContext): string {
  if (context.accountId === null) throw new WorkRefusal("caller-missing");
  return context.accountId;
}

/**
 * What a proof copies from the caller (the Account, the person, the address and the browser); refuses
 * `caller-missing` when any is unknown.
 *
 * @example
 * await approveApproval(database, { approvalId, ...requireCallerProof(context) }, options);
 */
export function requireCallerProof(context: OperationContext): CallerProof {
  const { accountId, person, ipAddress, userAgent } = context;
  if (accountId === null || person === null || ipAddress === null || userAgent === null)
    throw new WorkRefusal("caller-missing");
  return { accountId, person, ipAddress, userAgent };
}
