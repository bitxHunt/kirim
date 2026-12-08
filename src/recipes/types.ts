import type { Page } from "playwright";
import type { Profile } from "../config/profile.js";
import type { ApplicationPlan } from "../plan/plan.js";
import type { FillReport } from "../fill/report.js";
import type { QueueEntry } from "../queue/queue.js";

/**
 * What the runner should do on the current page:
 * - `fill`: a form page the recipe can fill
 * - `start`: the job page, where the recipe opens the application
 * - `wait`: the user must act first (sign in, solve a check)
 * - `manual`: a form page the recipe leaves to the user on purpose
 * - `review`: the last page before Submit
 */
export type StepKind = "fill" | "start" | "wait" | "manual" | "review";

export interface Step {
  /** Stable id, so the runner fills each page once. */
  readonly key: string;
  readonly kind: StepKind;
  readonly title: string;
  /** Shown to the user for `wait`, `manual` and `review` steps. */
  readonly hint?: string;
}

export interface FillContext {
  readonly page: Page;
  readonly profile: Profile;
  readonly entry: QueueEntry;
  /** What to send, from settings plus the job's own files (see `buildPlan`). */
  readonly plan: ApplicationPlan;
}

export interface Recipe {
  readonly id: string;
  readonly name: string;
  /** True when this recipe handles the URL. Hosts must be checked strictly. */
  matches(url: URL): boolean;
  detectStep(page: Page): Promise<Step | undefined>;
  /** Runs a `start` or `fill` step. Must never submit the application. */
  runStep(step: Step, context: FillContext): Promise<FillReport>;
}
