import type { Locator, Page } from "playwright";
import type { Candidates } from "../../fill/locate.js";

/**
 * Workday wraps every field in `div[data-automation-id^="formField-"]` with a
 * `<label>` (or `<legend>` for radio groups). Finding fields by their visible
 * label works across tenants and Workday versions; the known ids follow as
 * fallbacks. Each helper returns candidates, most reliable first.
 */

type Scope = Page | Locator;

const FIELD = '[data-automation-id^="formField-"]';
const TEXT_INPUT = 'input[type="text"], input:not([type]), input[type="email"], input[type="tel"]';

function pageOf(scope: Scope): Page {
  return "page" in scope && typeof scope.page === "function" ? scope.page() : (scope as Page);
}

/** The field wrapper whose label matches. */
export function field(scope: Scope, label: RegExp): Locator {
  return scope
    .locator(FIELD)
    .filter({ has: pageOf(scope).locator("label, legend").filter({ hasText: label }) });
}

const byAutomationId = (scope: Scope, ids: readonly string[]) =>
  ids.map((id) => scope.locator(`[data-automation-id="${id}"]`));

const byIdSuffix = (scope: Scope, suffixes: readonly string[], tag = "") =>
  suffixes.map((s) => scope.locator(`${tag}[id$="--${s}"]`));

export function textInput(
  scope: Scope,
  label: RegExp,
  ids: { suffix?: readonly string[]; automation?: readonly string[] } = {},
): Candidates {
  return [
    field(scope, label).locator(TEXT_INPUT),
    ...byIdSuffix(scope, ids.suffix ?? [], "input"),
    ...byAutomationId(scope, ids.automation ?? []),
    scope.getByLabel(label),
  ];
}

export function textArea(scope: Scope, label: RegExp, suffix: readonly string[] = []): Candidates {
  return [
    field(scope, label).locator("textarea"),
    ...byIdSuffix(scope, suffix, "textarea"),
    scope.locator("textarea").filter({ has: pageOf(scope).getByLabel(label) }),
  ];
}

/** A dropdown: either a listbox button or a search prompt input. */
export function dropdown(
  scope: Scope,
  label: RegExp,
  ids: { suffix?: readonly string[]; automation?: readonly string[] } = {},
): Candidates {
  const wrapper = field(scope, label);
  return [
    wrapper.locator('button[aria-haspopup="listbox"]'),
    wrapper.locator('[data-automation-id="multiSelectContainer"] input'),
    ...byIdSuffix(scope, ids.suffix ?? []),
    ...byAutomationId(scope, ids.automation ?? []),
  ];
}

export function checkbox(scope: Scope, label: RegExp, suffix: readonly string[] = []): Candidates {
  return [
    field(scope, label).locator('input[type="checkbox"]'),
    ...byIdSuffix(scope, suffix, 'input[type="checkbox"]'),
    scope.getByRole("checkbox", { name: label }),
  ];
}

export function radioGroup(
  scope: Scope,
  label: RegExp,
  automation: readonly string[] = [],
): Candidates {
  return [field(scope, label), ...byAutomationId(scope, automation)];
}

/** Month and Year segments inside a date field. */
export function monthYear(scope: Scope, label: RegExp, suffix: string) {
  const wrapper = field(scope, label);
  return {
    month: [
      wrapper.locator('input[aria-label="Month"]'),
      scope.locator(`input[id$="--${suffix}-dateSectionMonth-input"]`),
    ],
    year: [
      wrapper.locator('input[aria-label="Year"]'),
      scope.locator(`input[id$="--${suffix}-dateSectionYear-input"]`),
    ],
  } satisfies Record<string, Candidates>;
}

/**
 * A repeating section such as "Work Experience". The section has a heading
 * and an Add button; each entry is a group headed by an `h4` such as
 * "Work Experience 2". `title` is a regex source for both headings.
 */
export function section(page: Page, title: string) {
  const heading = new RegExp(`^\\s*${title}\\s*$`, "i");
  const entryHeading = new RegExp(`^\\s*${title}\\s+\\d+\\s*$`, "i");
  const add = /^add( another)?$/i;
  // Innermost element holding both the section heading and its Add button.
  const container = page
    .locator('[role="group"], fieldset, section, div')
    .filter({ has: page.getByRole("heading", { name: heading }) })
    .filter({ has: page.getByRole("button", { name: add }) })
    .last();
  const headings = page.locator("h4").filter({ hasText: entryHeading });
  return {
    container,
    addButton: [container.getByRole("button", { name: add })] satisfies Candidates,
    headings,
    entry(index: number): Candidates {
      const h = headings.nth(index);
      return [
        h.locator('xpath=ancestor::div[@role="group"][1]'),
        h.locator("xpath=ancestor::fieldset[1]/parent::div"),
      ];
    },
  };
}

export const workday = {
  applyButton: (page: Page): Candidates => [
    page.locator('[data-automation-id="adventureButton"]'),
    page.getByRole("button", { name: /^apply$/i }),
    page.getByRole("link", { name: /^apply$/i }),
  ],
  applyManually: (page: Page): Candidates => [
    page.locator('[data-automation-id="applyManually"]'),
    page.getByRole("button", { name: /apply manually/i }),
    page.getByRole("link", { name: /apply manually/i }),
  ],
  activeStep: (page: Page): Candidates => [
    page.locator('[data-automation-id="progressBarActiveStep"]'),
    page.locator('[aria-current="step"]'),
  ],
  pageHeading: (page: Page): Candidates => [
    page.locator('[data-automation-id="applyFlowPage"] h2'),
    page.locator("main h2, h2"),
  ],
  /** A site security check (e.g. Cloudflare) shown before the real page. */
  securityCheck: (page: Page): Candidates => [
    page.locator('[data-automation-id="cloudflare_error"]'),
    page.locator('iframe[src*="challenges.cloudflare.com"]'),
  ],
  signIn: (page: Page): Candidates => [
    page.locator('[data-automation-id="signInContent"]'),
    page.locator('[data-automation-id="createAccountContent"]'),
    page.locator('input[type="password"]'),
  ],
  fileInput: (page: Page): Candidates => [
    page.locator('[data-automation-id="file-upload-input-ref"]'),
    page.locator('input[type="file"]'),
  ],
} as const;
