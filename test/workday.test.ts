import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Profile, parseProfile } from "../src/config/profile.js";
import type { QueueEntry } from "../src/queue/queue.js";
import { recipeFor } from "../src/recipes/registry.js";
import { workdayRecipe } from "../src/recipes/workday/recipe.js";
import { fixture, useBrowser } from "./helpers/browser.js";
import { planFor } from "./helpers/plan.js";

const browser = useBrowser();

const profile: Profile = parseProfile(
  JSON.stringify({
    queueDir: "/tmp/queue",
    applicant: {
      firstName: "Alex",
      lastName: "Tan",
      email: "alex.tan@example.com",
      phone: { number: "91234567", deviceType: "Mobile" },
      address: { city: "Singapore", postalCode: "123456" },
      links: { linkedin: "https://linkedin.com/in/example", github: "https://github.com/example" },
    },
    experience: [
      { title: "Tutor", company: "Example Academy", from: "2025-09", to: "present" },
      {
        title: "Intern",
        company: "Example Pte. Ltd.",
        location: "Singapore",
        from: "2024-10",
        to: "2025-08",
        description: "- Built a dashboard.",
      },
    ],
    education: [
      {
        school: "Example University",
        degree: "Bachelor of Computing",
        fieldOfStudy: "Computer Science",
        from: "2026-08",
        to: "2030-05",
        grade: "4.0",
      },
    ],
    answers: { howDidYouHear: "LinkedIn", previouslyWorkedHere: false },
  }),
  "test profile",
);

let dir: string;
let entry: QueueEntry;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "apply-runner-"));
  const cv = join(dir, "Alex Tan - CV.pdf");
  await writeFile(cv, "%PDF-1.7");
  entry = { name: "Acme - Intern", dir, documents: { cv, extra: [] } };
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function workdayPage(step: string): Promise<Page> {
  const page = await browser.page("<!doctype html><body></body>");
  await page.addScriptTag({ content: await fixture("workday.js") });
  await page.evaluate((s) => {
    (window as unknown as { renderWorkday: (s: string) => void }).renderWorkday(s);
  }, step);
  return page;
}

async function run(step: string) {
  const page = await workdayPage(step);
  const detected = await workdayRecipe.detectStep(page);
  if (!detected) throw new Error("step not detected");
  const report = await workdayRecipe.runStep(detected, {
    page,
    profile,
    entry,
    plan: planFor({ cv: entry.documents.cv }),
  });
  return { page, detected, report };
}

const value = (page: Page, label: string, nth = 0) =>
  page
    .getByLabel(new RegExp(`^${label}`))
    .nth(nth)
    .inputValue();

describe("workday recipe", () => {
  it("only matches https Workday hosts", () => {
    expect(recipeFor(new URL("https://acme.wd3.myworkdayjobs.com/en-US/x"))).toBe(workdayRecipe);
    expect(recipeFor(new URL("http://acme.wd3.myworkdayjobs.com/x"))).toBeUndefined();
    expect(recipeFor(new URL("https://myworkdayjobs.com.evil.example/x"))).toBeUndefined();
    expect(recipeFor(new URL("https://evilmyworkdayjobs.com/x"))).toBeUndefined();
  });

  it("fills My Information", async () => {
    const { page, detected, report } = await run("My Information");
    expect(detected.kind).toBe("fill");
    expect(await value(page, "First Name")).toBe("Alex");
    expect(await value(page, "Last Name")).toBe("Tan");
    expect(await value(page, "City")).toBe("Singapore");
    expect(await value(page, "Phone Number")).toBe("91234567");
    expect(await page.locator('button[aria-haspopup="listbox"]').innerText()).toBe("Mobile");
    expect(await page.getByRole("radio", { name: "No" }).isChecked()).toBe(true);
    expect(report.results.find((r) => r.field === "Email")?.detail).toMatch(/read-only/);
    expect(report.count("failed")).toBe(0);
  });

  it("fills My Experience, adding entries as needed", async () => {
    const { page, report } = await run("My Experience");
    expect(report.attention).toEqual([]);
    expect(await value(page, "Job Title", 0)).toBe("Tutor");
    expect(await value(page, "Job Title", 1)).toBe("Intern");
    expect(
      await page
        .getByLabel(/^I currently work here/)
        .first()
        .isChecked(),
    ).toBe(true);
    // Job 1 is current, so its "To" month stays empty; job 2 starts at index 2.
    expect(await page.getByLabel("Month").nth(1).inputValue()).toBe("");
    expect(await page.getByLabel("Month").nth(2).inputValue()).toBe("10");
    expect(await page.getByLabel("Year").nth(3).inputValue()).toBe("2025");
    expect(await value(page, "URL")).toBe("https://github.com/example");
    expect(await value(page, "Overall Result")).toBe("4.0");
    expect(await page.getByText("Computer Science", { exact: true }).count()).toBe(1);
  });

  it("is idempotent: a second pass adds nothing and changes nothing", async () => {
    const { page, detected } = await run("My Experience");
    const again = await workdayRecipe.runStep(detected, {
      page,
      profile,
      entry,
      plan: planFor({ cv: entry.documents.cv }),
    });
    expect(await page.locator("h4").count()).toBe(4);
    expect(again.count("filled")).toBeLessThanOrEqual(6); // only date segments are retyped
    expect(again.attention).toEqual([]);
  });

  it("waits for the user on a security check page", async () => {
    const page = await browser.page(
      '<div data-automation-id="cloudflare_error">Security Check</div>',
    );
    const step = await workdayRecipe.detectStep(page);
    expect(step?.kind).toBe("wait");
    expect(step?.title).toBe("Security check");
  });

  it("never clicks Save and Continue", async () => {
    const { page } = await run("My Information");
    expect(await page.locator('[data-automation-id="progressBarActiveStep"]').innerText()).toBe(
      "My Information",
    );
  });
});
