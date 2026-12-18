import type { Application } from "../store/applications.js";
import { singaporeTime } from "../util/dates.js";

export type Result = Partial<Pick<Application, "applied" | "applied_at" | "skip">>;

const CONFIRM_MS = 2_000;

/**
 * Turns the pages the assistant sees into a result for the sheet.
 *
 * - Sent after the form was open: applied, now.
 * - The job page says "already applied": applied. The time is now if the form
 *   was open in this run, otherwise unknown.
 * - Not eligible: skipped.
 *
 * Job-page states are checked twice, because a button is also disabled while
 * the page loads. "Sent" wording without an open form is ignored: a job
 * description can contain the same words.
 */
export class ResultWatch {
  #formSeen = false;
  #result: Result | undefined;
  #stopped = false;

  constructor(
    /** The key of the page state showing right now. */
    private readonly currentKey: () => Promise<string | undefined>,
    private readonly onResult: (result: Result) => void,
    private readonly confirmMs = CONFIRM_MS,
  ) {}

  get formSeen(): boolean {
    return this.#formSeen;
  }

  get result(): Result | undefined {
    return this.#result;
  }

  /** Ignores anything still being checked. */
  stop(): void {
    this.#stopped = true;
  }

  async step(key: string): Promise<void> {
    if (key.startsWith("fill:")) this.#formSeen = true;
    if (this.#result) return;
    if (key === "submitted") {
      if (this.#formSeen) this.#settle({ applied: true, applied_at: singaporeTime() });
      return;
    }
    if (key !== "already-applied" && key !== "not-eligible") return;

    const at = this.#formSeen ? singaporeTime() : "";
    await new Promise((resolve) => setTimeout(resolve, this.confirmMs));
    if ((await this.currentKey().catch(() => undefined)) !== key) return;
    this.#settle(
      key === "not-eligible" ? { skip: "not eligible" } : { applied: true, applied_at: at },
    );
  }

  #settle(result: Result): void {
    if (this.#result || this.#stopped) return;
    this.#result = result;
    this.onResult(result);
  }
}
