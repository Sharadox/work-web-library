import { expect, test } from "vitest";
import {
  createOperationContext,
  requireCallerAccount,
  requireCallerProof,
} from "@sharadox/work-web-library/operation-context";

const accountId = "01900000-0000-7000-8000-000000000001";
const person = { name: "Ana", identifier: "ana", email: "ana@example.com" };

test("a context names nobody unless told", () => {
  expect(createOperationContext()).toEqual({
    accountId: null,
    roleIds: [],
    person: null,
    ipAddress: null,
    userAgent: null,
  });
  expect(createOperationContext({ accountId, roleIds: ["r"] })).toMatchObject({ accountId, roleIds: ["r"] });
});

test("an operation acting for the caller needs their Account", () => {
  expect(requireCallerAccount(createOperationContext({ accountId }))).toBe(accountId);
  expect(() => requireCallerAccount(createOperationContext())).toThrow("caller-missing");
});

test("a proof needs the Account, the person, the address and the browser", () => {
  const full = createOperationContext({ accountId, person, ipAddress: "192.0.2.1", userAgent: "Firefox" });
  expect(requireCallerProof(full)).toEqual({ accountId, person, ipAddress: "192.0.2.1", userAgent: "Firefox" });
  for (const missing of ["accountId", "person", "ipAddress", "userAgent"] as const)
    expect(() => requireCallerProof({ ...full, [missing]: null })).toThrow("caller-missing");
});
