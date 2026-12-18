import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseProfile } from "../src/config/profile.js";
import type { QueueEntry } from "../src/queue/queue.js";
import { recipeFor } from "../src/recipes/registry.js";
import { talentConnectRecipe } from "../src/recipes/talentconnect/recipe.js";
import { fixture, useBrowser } from "./helpers/browser.js";
import { planFor } from "./helpers/plan.js";

const browser = useBrowser();
const profile = parseProfile(
  JSON.stringify({
    queueDir: "/tmp/q",
    applicant: {
      firstName: "Alex",
      lastName: "Tan",
      email: "a@example.com",
      phone: { number: "91234567" },
    },
  }),
  "test",
);

let dir: string;
let entry: QueueEntry;
let testimonial: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "apply-runner-"));
  const cv = join(dir, "Alex Tan - CV.pdf");
  const coverLetter = join(dir, "Alex Tan - Cover Letter.pdf");
  testimonial = join(dir, "Alex Tan - Testimonial.pdf");
  await Promise.all([
    writeFile(cv, "%PDF-1.7"),
    writeFile(coverLetter, "%PDF-1.7"),
    writeFile(testimonial, "%PDF-1.7"),
  ]);
  entry = { name: "Acme - Intern", dir, documents: { cv, coverLetter, extra: [] } };
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const plan = (motivation?: string) =>
  planFor({
    ...entry.documents,
    ...(motivation === undefined ? {} : { motivation }),
    supporting: [testimonial],
  });

async function jobPage(mode: string): Promise<Page> {
  const page = await browser.page("<!doctype html><body></body>");
  await page.addScriptTag({ content: await fixture("talentconnect.js") });
  await page.evaluate((m) => {
    (window as unknown as { renderTalentConnect: (m: string) => void }).renderTalentConnect(m);
  }, mode);
  return page;
}

async function step(page: Page) {
  const found = await talentConnectRecipe.detectStep(page);
  if (!found) throw new Error("no step");
  return {
    found,
    report: await talentConnectRecipe.runStep(found, {
      page,
      profile,
      entry,
      plan: plan(),
    }),
  };
}

describe("talentconnect recipe", () => {
  it("matches only the NUS TalentConnect host over https", () => {
    const url = "https://nus-talentconnect.app.kinobi.asia/jobs/123-x";
    expect(recipeFor(new URL(url))).toBe(talentConnectRecipe);
    expect(recipeFor(new URL(url.replace("https", "http")))).toBeUndefined();
    expect(recipeFor(new URL("https://evil.app.kinobi.asia/jobs/1"))).toBeUndefined();
  });

  it("types the planned motivation, and skips fields turned off", async () => {
    const page = await jobPage("eligible");
    await step(page); // Easy Apply
    const found = await talentConnectRecipe.detectStep(page);
    const report = await talentConnectRecipe.runStep(found!, {
      page,
      profile,
      entry,
      plan: {
        ...plan("I would like to help Acme."),
        coverLetter: { use: false, reason: "turned off in settings" },
      },
    });
    expect(await page.getByPlaceholder(/motivation/).inputValue()).toBe(
      "I would like to help Acme.",
    );
    expect(await page.locator("#upload-cover-letter").inputValue()).toBe("");
    expect(report.results.find((r) => r.field === "Cover letter")?.detail).toBe(
      "turned off in settings",
    );
    expect(report.attention.map((r) => r.field)).toEqual(["Declaration"]);
  });

  it("reports an already-applied job instead of clicking the disabled button", async () => {
    const page = await jobPage("eligible");
    await page.evaluate(() => {
      const button = document.querySelector<HTMLButtonElement>(
        "[data-tour='jobs.job-detail.easy-apply-button']",
      )!;
      button.disabled = true;
      button.textContent = "Applied";
    });
    const found = await talentConnectRecipe.detectStep(page);
    expect(found).toMatchObject({ kind: "review", title: "Already applied" });
  });

  it("flags jobs the programme has not approved", async () => {
    const page = await jobPage("not-eligible");
    const found = await talentConnectRecipe.detectStep(page);
    expect(found?.title).toBe("Not eligible");
    expect(found?.kind).toBe("manual");
  });

  it("opens Easy Apply, then uploads both documents and leaves the rest to the user", async () => {
    const page = await jobPage("eligible");
    const first = await step(page);
    expect(first.found.kind).toBe("start");

    const { found, report } = await step(page);
    expect(found.kind).toBe("fill");
    expect(await page.locator("#upload-resume").inputValue()).toBe("Alex Tan - CV.pdf");
    expect(await page.locator("#upload-cover-letter").inputValue()).toBe(
      "Alex Tan - Cover Letter.pdf",
    );
    expect(
      await page.locator('[data-testid="application-form-resume-type-upload"]').isChecked(),
    ).toBe(true);
    expect(report.count("failed")).toBe(0);
    expect(report.attention.map((r) => r.field)).toEqual(["Motivation (required)", "Declaration"]);
    expect(await page.locator('[data-testid="application-term-declaration"]').isChecked()).toBe(
      false,
    );
  });
});
