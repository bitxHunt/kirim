import { type BrowserContext, chromium } from "playwright";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseProfile } from "../src/config/profile.js";
import type { FillReport } from "../src/fill/report.js";
import type { Step } from "../src/recipes/types.js";
import { workdayRecipe } from "../src/recipes/workday/recipe.js";
import { Assistant } from "../src/runner/assistant.js";
import { fixture } from "./helpers/browser.js";
import { planFor } from "./helpers/plan.js";

const profile = parseProfile(
  JSON.stringify({
    queueDir: "/tmp/q",
    applicant: {
      firstName: "Alex",
      lastName: "Tan",
      email: "alex.tan@example.com",
      phone: { number: "91234567" },
    },
  }),
  "test",
);
const entry = { name: "Acme - Intern", dir: "/tmp/q/acme", documents: { extra: [] } };

async function servedPage(context: BrowserContext, url: string, step: string) {
  const script = await fixture("workday.js");
  await context.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><body><script>${script}</script><script>renderWorkday(${JSON.stringify(step)})</script></body>`,
    }),
  );
  const page = await context.newPage();
  await page.goto(url);
  return page;
}

function track(context: BrowserContext) {
  const steps: Step[] = [];
  const reports: FillReport[] = [];
  const errors: string[] = [];
  const assistant = new Assistant(
    context,
    workdayRecipe,
    { profile, entry, plan: planFor({}) },
    {
      onStep: (s) => steps.push(s),
      onReport: (_, r) => reports.push(r),
      onError: (e) => errors.push(e),
    },
  );
  return { assistant, steps, reports, errors };
}

const until = async (check: () => boolean, ms = 8_000) => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
  return check();
};

describe("Assistant", () => {
  let context: BrowserContext;
  beforeEach(async () => {
    const browser = await chromium.launch();
    context = await browser.newContext();
    context.on("close", () => void browser.close());
  });
  afterEach(async () => {
    await context.close();
  });

  it("fills a Workday page once as it opens", async () => {
    const page = await servedPage(
      context,
      "https://acme.wd3.myworkdayjobs.com/apply",
      "My Information",
    );
    const { assistant, reports, errors } = track(context);
    assistant.start();
    expect(await until(() => reports.length === 1)).toBe(true);
    await new Promise((r) => setTimeout(r, 1_500)); // a few more polls
    assistant.stop();
    expect(reports).toHaveLength(1);
    expect(errors).toEqual([]);
    expect(await page.getByLabel(/^First Name/).inputValue()).toBe("Alex");
  });

  it("never fills pages on other hosts", async () => {
    const page = await servedPage(context, "https://example.com/apply", "My Information");
    const { assistant, steps, reports } = track(context);
    assistant.start();
    await new Promise((r) => setTimeout(r, 1_500));
    assistant.stop();
    expect(steps).toEqual([]);
    expect(reports).toEqual([]);
    expect(await page.getByLabel(/^First Name/).inputValue()).toBe("");
  });
});
