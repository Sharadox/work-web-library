/** How a display number is written: `LPD-2027-0001` (prefix, year, four digits) or `53` (no prefix, no year). */
export interface NumberFormat {
  /** Text before the number, with its own separator (`"LPD-"`), or `""`. */
  prefix: string;
  /** Whether the count restarts each year (in the company's time zone), the year written after the prefix. */
  yearly: boolean;
  /** The least digits, zero-padded (4 → `0001`); 1 writes the number as it is. */
  digits: number;
  /** What stands between the year and the count of a yearly number: `"-"` (`2027-0001`) unless told, `"/"` for `2027/1`. */
  separator?: string;
}

/** What the work functions need to know about the company: its money, its clock and its numbering. */
export interface WorkOptions {
  /** The company's currency (ISO 4217, `EUR`). */
  currency: string;
  /** Whether prices are typed with tax (what the client pays) or without it (tax added on top). */
  pricesIncludeTax: boolean;
  /** The company's time zone (`Europe/Lisbon`): days, deadlines and years are read there. */
  timeZone: string;
  /** Round tax per line (`line`, the default) or once per rate. */
  taxRounding?: "line" | "rate";
  /** How job and quotation numbers are written. */
  numbering: { job: NumberFormat; quotation: NumberFormat };
  /** The current instant; `new Date()` when absent (tests pass a fixed one). */
  now?: () => Date;
}
