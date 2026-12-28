/** The person an approval or acceptance proof copies, as the account system names them. */
export interface OperationPerson {
  name: string;
  identifier: string;
  email: string;
}

/**
 * Who calls an operation, as the application knows it from the session and the request (never from the input an
 * agent or a browser sends): the signed-in Account, its Roles, the person's Name, Identifier and Email, the request's
 * address and browser. A system job calls with nobody (`createOperationContext()`).
 */
export interface OperationContext {
  accountId: string | null;
  roleIds: readonly string[];
  person: OperationPerson | null;
  ipAddress: string | null;
  userAgent: string | null;
}

/** What a proof (an acceptance, an approval) copies from the caller. */
export interface CallerProof {
  accountId: string;
  person: OperationPerson;
  ipAddress: string;
  userAgent: string;
}
