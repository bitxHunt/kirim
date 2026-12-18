import { cleanText } from "../util/text.js";

/** What happened to one form field. Values are never stored, only names. */
export type FieldStatus =
  | "filled" // we set it
  | "unchanged" // it already held the right value
  | "skipped" // the profile has no value for it, or the form has no such field
  | "manual" // left for the user on purpose (legal questions, extra entries)
  | "failed"; // we tried and it did not stick

export interface FieldResult {
  readonly field: string;
  readonly status: FieldStatus;
  readonly detail?: string;
}

export class FillReport {
  readonly #results: FieldResult[] = [];

  constructor(readonly step: string) {}

  add(field: string, status: FieldStatus, detail?: string): void {
    // Details can quote the page, so they are cleaned before anything prints them.
    this.#results.push(
      detail === undefined ? { field, status } : { field, status, detail: cleanText(detail) },
    );
  }

  get results(): readonly FieldResult[] {
    return this.#results;
  }

  count(status: FieldStatus): number {
    return this.#results.filter((r) => r.status === status).length;
  }

  /** Fields that need the user's attention. */
  get attention(): readonly FieldResult[] {
    return this.#results.filter((r) => r.status === "failed" || r.status === "manual");
  }
}
