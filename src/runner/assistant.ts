import type { BrowserContext, Page } from "playwright";
import { SafetyError } from "../fill/filler.js";
import type { FillReport } from "../fill/report.js";
import { cleanText } from "../util/text.js";
import type { FillContext, Recipe, Step } from "../recipes/types.js";

export interface AssistantEvents {
  /** A new page was reached. */
  onStep(step: Step): void;
  /** A page was filled. */
  onReport(step: Step, report: FillReport): void;
  onError(message: string): void;
}

export interface FieldInfo {
  readonly field: string;
  readonly label: string;
  readonly control: string;
}

const POLL_MS = 1_000;

/**
 * Watches the browser and fills each recognised page once, as the user moves
 * through the application. The user does all navigation between pages, so
 * nothing here can move the application forward or submit it.
 *
 * Filling only runs on pages whose URL the recipe accepts, so a redirect to
 * an unexpected site never receives profile data.
 */
export class Assistant {
  readonly #done = new Set<string>();
  #current: Step | undefined;
  #busy = false;
  #timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly browser: BrowserContext,
    private readonly recipe: Recipe,
    private readonly context: Omit<FillContext, "page">,
    private readonly events: AssistantEvents,
  ) {}

  start(): void {
    const loop = async () => {
      await this.#tick();
      this.#timer = setTimeout(() => void loop(), POLL_MS);
    };
    void loop();
  }

  stop(): void {
    clearTimeout(this.#timer);
  }

  /** Fills the current page again, even if it was filled before. */
  async refill(): Promise<void> {
    const page = this.currentPage();
    if (!page) {
      this.events.onError("No application page is open.");
      return;
    }
    const step = await this.recipe.detectStep(page);
    if (step?.kind !== "fill") {
      this.events.onError("This page has nothing to fill.");
      return;
    }
    await this.#run(page, step);
  }

  /** Lists the form fields on the current page (labels only, never values). */
  async describeFields(): Promise<FieldInfo[]> {
    const page = this.currentPage();
    if (!page) return [];
    const fields = await page.locator('[data-automation-id^="formField-"]').evaluateAll((nodes) =>
      nodes.map((node) => {
        const control = node.querySelector("input, textarea, button, select");
        const kind = control
          ? `${control.tagName.toLowerCase()}${control.getAttribute("type") ? `[${control.getAttribute("type") ?? ""}]` : ""}`
          : "none";
        return {
          field: node.getAttribute("data-automation-id") ?? "",
          label: (node.querySelector("label, legend")?.textContent ?? "").trim(),
          control: kind,
        };
      }),
    );
    return fields.map(({ field, label, control }) => ({
      field: cleanText(field),
      label: cleanText(label),
      control: cleanText(control),
    }));
  }

  /** The newest open tab the recipe handles. */
  currentPage(): Page | undefined {
    return this.browser
      .pages()
      .filter((page) => !page.isClosed() && this.#accepts(page.url()))
      .at(-1);
  }

  #accepts(href: string): boolean {
    try {
      return this.recipe.matches(new URL(href));
    } catch {
      return false;
    }
  }

  async #tick(): Promise<void> {
    if (this.#busy) return;
    const page = this.currentPage();
    if (!page) return;
    const step = await this.recipe.detectStep(page).catch(() => undefined);
    if (!step || step.key === this.#current?.key) return;
    this.#current = step;
    this.events.onStep(step);
    if ((step.kind === "fill" || step.kind === "start") && !this.#done.has(step.key)) {
      await this.#run(page, step);
    }
  }

  async #run(page: Page, step: Step): Promise<void> {
    if (this.#busy) return;
    this.#busy = true;
    try {
      const report = await this.recipe.runStep(step, { ...this.context, page });
      this.#done.add(step.key);
      this.events.onReport(step, report);
    } catch (error) {
      if (error instanceof SafetyError) this.events.onError(error.message);
      else if (!page.isClosed())
        this.events.onError(`Could not fill "${step.title}": ${firstLine(error)}`);
    } finally {
      this.#busy = false;
    }
  }
}

function firstLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return cleanText(message.split("\n")[0] ?? message);
}
