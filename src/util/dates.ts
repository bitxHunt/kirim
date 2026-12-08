export interface MonthYear {
  /** Two digits, `01` to `12`. */
  readonly month: string;
  /** Four digits. */
  readonly year: string;
}

/** Splits a validated `YYYY-MM` string. */
export function splitYearMonth(value: string): MonthYear {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match?.[1] || !match[2]) throw new Error(`Expected YYYY-MM, got ${JSON.stringify(value)}`);
  return { year: match[1], month: match[2] };
}
