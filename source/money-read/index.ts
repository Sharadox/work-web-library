import { createMoney } from "@sharadox/money-web-library/money";
import type { Money } from "@sharadox/money-web-library/money/type";

/**
 * An amount column (`bigint` minor units, read as text or a number by the driver) as `Money`.
 *
 * @example
 * readMoney("12345", "EUR"); // { amount: 12345, currency: "EUR" }
 */
export function readMoney(value: string | number, currency: string): Money {
  return createMoney(Number(value), currency);
}
