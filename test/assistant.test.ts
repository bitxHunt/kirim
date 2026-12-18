import { type BrowserContext, chromium } from "playwright";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseProfile } from "../src/config/profile.js";
import { Filler } from "../src/fill/filler.js";
import { FillReport } from "../src/fill/report.js";
import type { Recipe, Step } from "../src/recipes/types.js";
import { Assistant } from "../src/runner/assistant.js";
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

/** A one-page portal, so these tests cover the assistant and not a real recipe. */
const demoRecipe: Recipe = {
  id: "demo",
  name: "Demo",
  matches: (url) => url.protocol === "https:" && url.hostname === "jobs.example.com",
  async detectStep(page) {
    const open = await page.getByLabel("First Name").isVisible();
    return open ? { key: "fill:info", kind: "fill", title: "My Information" } : undefined;
  },
  async runStep(step, { page, profile: { applicant } }) {
    const report = new FillReport(step.title);
    await new Filler(page, report).text(
      "First Name",
      [page.getByLabel("First Name")],
      applicant.firstName,
    );
    return report;
  },
};

async function servedPage(context: BrowserContext, url: string) {
  await context.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><body><label>First Name <input></label></body>",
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
    demoRecipe,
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

  it("fills a page once as it opens", async () => {
    const page = await servedPage(context, "https://jobs.example.com/apply");
    const { assistant, reports, errors } = track(context);
    assistant.start();
    expect(await until(() => reports.length === 1)).toBe(true);
    await new Promise((r) => setTimeout(r, 1_500)); // a few more polls
    assistant.stop();
    expect(reports).toHaveLength(1);
    expect(errors).toEqual([]);
    expect(await page.getByLabel("First Name").inputValue()).toBe("Alex");
  });

  it("never fills pages on other hosts", async () => {
    const page = await servedPage(context, "https://example.com/apply");
    const { assistant, steps, reports } = track(context);
    assistant.start();
    await new Promise((r) => setTimeout(r, 1_500));
    assistant.stop();
    expect(steps).toEqual([]);
    expect(reports).toEqual([]);
    expect(await page.getByLabel("First Name").inputValue()).toBe("");
  });
});
