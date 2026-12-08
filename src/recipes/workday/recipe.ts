import type { Page } from "playwright";
import { Filler } from "../../fill/filler.js";
import { type Candidates, firstVisible, waitForAny } from "../../fill/locate.js";
import { FillReport } from "../../fill/report.js";
import type { FillContext, Recipe, Step } from "../types.js";
import { fillMyExperience } from "./my-experience.js";
import { fillMyInformation } from "./my-information.js";
import { workday } from "./selectors.js";

/** Workday career sites live on these hosts (e.g. `acme.wd3.myworkdayjobs.com`). */
const HOSTS = /(^|\.)(myworkdayjobs\.com|myworkdaysite\.com)$/i;

const SETTLE_TIMEOUT_MS = 5_000;

interface PageRule {
  readonly match: RegExp;
  readonly kind: Step["kind"];
  readonly hint?: string;
}

/** How each Workday page title is handled, checked in order. */
const PAGE_RULES: readonly PageRule[] = [
  { match: /my information/i, kind: "fill" },
  { match: /my experience/i, kind: "fill" },
  { match: /review/i, kind: "review", hint: "Check every page, then press Submit yourself." },
  {
    match: /question|disclosure|self.?identif|voluntary|eligib/i,
    kind: "manual",
    hint: "Questions about eligibility and disclosures are yours to answer.",
  },
];

async function textOf(candidates: Candidates): Promise<string | undefined> {
  const el = await firstVisible(candidates);
  const text = (await el?.innerText().catch(() => ""))?.replace(/\s+/g, " ").trim();
  return text || undefined;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export const workdayRecipe: Recipe = {
  id: "workday",
  name: "Workday",

  matches: (url) => url.protocol === "https:" && HOSTS.test(url.hostname),

  async detectStep(page: Page): Promise<Step | undefined> {
    if (await firstVisible(workday.securityCheck(page))) {
      return {
        key: "security-check",
        kind: "wait",
        title: "Security check",
        hint: "The site wants to confirm you are human. Complete it in the browser yourself.",
      };
    }
    if (await firstVisible(workday.signIn(page))) {
      return {
        key: "sign-in",
        kind: "wait",
        title: "Sign in",
        hint: "Sign in or create your Workday account in the browser. Filling resumes after.",
      };
    }
    const title =
      (await textOf(workday.activeStep(page))) ?? (await textOf(workday.pageHeading(page)));
    if (title) {
      const rule = PAGE_RULES.find((r) => r.match.test(title));
      if (rule)
        return { key: `${rule.kind}:${slug(title)}`, kind: rule.kind, title, ...hint(rule) };
    }
    if (await firstVisible(workday.applyManually(page))) {
      return { key: "start:choose", kind: "start", title: "Start application" };
    }
    if (await firstVisible(workday.applyButton(page))) {
      return { key: "start:job", kind: "start", title: "Job page" };
    }
    if (title) {
      return {
        key: `manual:${slug(title)}`,
        kind: "manual",
        title,
        hint: "This page is not automated yet: fill it by hand.",
      };
    }
    return undefined;
  },

  async runStep(step: Step, { page, profile, plan }: FillContext): Promise<FillReport> {
    const report = new FillReport(step.title);
    const fill = new Filler(page, report);
    if (step.kind === "start") {
      await startApplication(fill);
      return report;
    }
    // Wait for the form to render before looking for fields.
    await waitForAny([page.locator('[data-automation-id^="formField-"]')], SETTLE_TIMEOUT_MS);
    if (/my information/i.test(step.title)) await fillMyInformation(fill, profile);
    else if (/my experience/i.test(step.title))
      await fillMyExperience(fill, profile, plan.cv.use ? plan.cv.value : undefined);
    return report;
  },
};

function hint(rule: PageRule): { hint?: string } {
  return rule.hint === undefined ? {} : { hint: rule.hint };
}

/** Job page: Apply, then "Apply Manually" (Workday's resume parsing is unreliable). */
async function startApplication(fill: Filler): Promise<void> {
  const { page, report } = fill;
  if (!(await fill.click("Apply Manually", workday.applyManually(page)))) {
    if (!(await fill.click("Apply", workday.applyButton(page)))) {
      report.add("Apply", "failed", "no Apply button found");
      return;
    }
    report.add("Apply", "filled");
    if (!(await fill.click("Apply Manually", workday.applyManually(page), SETTLE_TIMEOUT_MS))) {
      report.add("Apply Manually", "manual", "pick how to apply in the browser");
      return;
    }
  }
  report.add("Apply Manually", "filled");
}
