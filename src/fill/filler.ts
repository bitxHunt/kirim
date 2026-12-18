import { basename } from "node:path";
import type { Locator, Page } from "playwright";
import { splitYearMonth } from "../util/dates.js";
import { cleanText } from "../util/text.js";
import { type Candidates, firstVisible, waitForAny } from "./locate.js";
import type { FieldStatus, FillReport } from "./report.js";

/** Never click anything that could send the application. */
const SUBMIT_WORDS = /\b(submit|send application|finish)\b/i;

export class SafetyError extends Error {
  override readonly name = "SafetyError";
}

type Outcome = Exclude<FieldStatus, "manual">;

const OPTION_TIMEOUT_MS = 3_000;
const CLICK_TIMEOUT_MS = 5_000;

const normalise = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Field-level actions bound to one page and one report. Each action looks the
 * field up, sets it, checks it stuck, and records the outcome. Actions never
 * throw for a missing or stubborn field: they record it and move on, so one bad
 * field never stops the rest of the page.
 */
export class Filler {
  constructor(
    readonly page: Page,
    readonly report: FillReport,
  ) {}

  /** Types into a text input or textarea. */
  async text(field: string, candidates: Candidates, value: string | undefined): Promise<void> {
    await this.#attempt(field, value, candidates, async (el, v) => {
      if ((await el.inputValue()) === v) return "unchanged";
      if (!(await el.isEditable())) return ["skipped", "read-only on this form"];
      await el.fill(v);
      // Some React inputs ignore programmatic fills: fall back to real typing.
      if ((await el.inputValue()) !== v) {
        await el.fill("");
        await el.pressSequentially(v, { delay: 10 });
      }
      await el.blur();
      return (await el.inputValue()) === v ? "filled" : "failed";
    });
  }

  async checkbox(
    field: string,
    candidates: Candidates,
    checked: boolean | undefined,
  ): Promise<void> {
    await this.#attempt(field, checked, candidates, async (el, want) => {
      if ((await el.isChecked()) === want) return "unchanged";
      try {
        await el.setChecked(want, { timeout: 2_000 });
      } catch {
        // UI kits (Vuetify, MUI) hide the real input under a styled overlay
        // that swallows pointer clicks. A DOM click event still toggles it.
        await el.dispatchEvent("click");
      }
      return (await el.isChecked()) === want ? "filled" : "failed";
    });
  }

  /** Picks a radio button by its accessible name inside a group. */
  async radio(field: string, groups: Candidates, label: string | undefined): Promise<void> {
    await this.#attempt(field, label, groups, async (group, name) => {
      const option = group.getByRole("radio", { name, exact: true });
      if (!(await option.count())) return "failed";
      if (await option.isChecked()) return "unchanged";
      await option.check();
      return (await option.isChecked()) ? "filled" : "failed";
    });
  }

  /**
   * Picks a value from a dropdown. Handles both Workday patterns: a button
   * that opens a listbox, and a search box that lists matching options.
   */
  async choose(field: string, candidates: Candidates, value: string | undefined): Promise<void> {
    await this.#attempt(field, value, candidates, async (el, v) => {
      const isButton = (await el.evaluate((node) => node.tagName)) === "BUTTON";
      return isButton ? this.#chooseFromListbox(el, v) : this.#chooseFromSearch(el, v);
    });
  }

  /**
   * Types a `YYYY-MM` date into Workday's segmented date inputs. Fields that
   * only ask for a year (education) get just the year.
   */
  async monthYear(
    field: string,
    month: Candidates,
    year: Candidates,
    value: string | undefined,
  ): Promise<void> {
    await this.#attempt(field, value, year, async (yearEl, v) => {
      const date = splitYearMonth(v);
      const monthEl = await firstVisible(month);
      if (monthEl) await this.#typeSegment(monthEl, date.month);
      await this.#typeSegment(yearEl, date.year);
      return "filled";
    });
  }

  /** Attaches a local file to a file input (hidden inputs work too). */
  async upload(field: string, candidates: Candidates, path: string | undefined): Promise<void> {
    if (path === undefined) {
      this.report.add(field, "skipped", "no file in queue folder");
      return;
    }
    if (await this.page.getByText(basename(path), { exact: true }).count()) {
      this.report.add(field, "unchanged");
      return;
    }
    // File inputs are usually hidden, so look them up without a visibility check.
    for (const candidate of candidates) {
      const input = candidate.first();
      if (!(await input.count())) continue;
      try {
        await input.setInputFiles(path);
        this.report.add(field, "filled");
        return;
      } catch (error) {
        this.report.add(field, "failed", errorText(error));
        return;
      }
    }
    this.report.add(field, "skipped", "no upload box on this page");
  }

  /** Clicks a button that is not a submit button. */
  async click(field: string, candidates: Candidates, timeoutMs = 0): Promise<boolean> {
    const el = timeoutMs ? await waitForAny(candidates, timeoutMs) : await firstVisible(candidates);
    if (!el || !(await el.isEnabled().catch(() => false))) return false;
    await assertNotSubmit(el);
    await el.click({ timeout: CLICK_TIMEOUT_MS });
    return true;
  }

  async #attempt<T>(
    field: string,
    value: T | undefined,
    candidates: Candidates,
    act: (el: Locator, value: T) => Promise<Outcome | [Outcome, string]>,
  ): Promise<void> {
    if (value === undefined) {
      this.report.add(field, "skipped", "not in profile");
      return;
    }
    const el = await firstVisible(candidates);
    if (!el) {
      this.report.add(field, "skipped", "not on this page");
      return;
    }
    try {
      const outcome = await act(el, value);
      if (Array.isArray(outcome)) this.report.add(field, ...outcome);
      else this.report.add(field, outcome);
    } catch (error) {
      if (error instanceof SafetyError) throw error;
      this.report.add(field, "failed", errorText(error));
    }
  }

  async #chooseFromListbox(button: Locator, value: string): Promise<Outcome> {
    if (normalise(await button.innerText()) === normalise(value)) return "unchanged";
    await assertNotSubmit(button);
    await button.click();
    const option = this.page.getByRole("option", { name: value, exact: true });
    try {
      await option.first().click({ timeout: OPTION_TIMEOUT_MS });
    } catch {
      await this.page.keyboard.press("Escape");
      return "failed";
    }
    return normalise(await button.innerText()) === normalise(value) ? "filled" : "failed";
  }

  async #chooseFromSearch(input: Locator, value: string): Promise<Outcome> {
    // Workday shows picked values as pills next to the search box.
    const container = input.locator(
      "xpath=ancestor::*[@data-automation-id='multiSelectContainer'][1]",
    );
    const picked = container.getByText(value, { exact: true });
    if (await picked.count()) return "unchanged";
    await input.fill(value);
    await input.press("Enter");
    const option = this.page
      .locator('[data-automation-id="promptOption"], [role="option"]')
      .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(value)}\\s*$`, "i") });
    try {
      await option.first().click({ timeout: OPTION_TIMEOUT_MS });
      return "filled";
    } catch {
      await input.fill("");
      await this.page.keyboard.press("Escape");
      return "failed";
    }
  }

  async #typeSegment(el: Locator, digits: string): Promise<void> {
    await el.click();
    await el.press("ControlOrMeta+a");
    await el.pressSequentially(digits, { delay: 20 });
  }
}

async function assertNotSubmit(el: Locator): Promise<void> {
  const label = await el.evaluate((node) =>
    [
      node.textContent,
      node.getAttribute("aria-label"),
      node.getAttribute("value"),
      node.getAttribute("data-automation-id"),
      node.getAttribute("type"),
    ]
      .filter(Boolean)
      .join(" "),
  );
  if (
    SUBMIT_WORDS.test(label) ||
    /\b(pageFooterNextButton|bottom-navigation-next-button)\b/.test(label)
  ) {
    throw new SafetyError(`Refused to click "${cleanText(label)}": submitting is left to you.`);
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.split("\n")[0] ?? message;
}
