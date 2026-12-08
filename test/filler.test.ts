import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Filler, SafetyError } from "../src/fill/filler.js";
import { FillReport } from "../src/fill/report.js";
import { fixture, useBrowser } from "./helpers/browser.js";

const browser = useBrowser();

async function setup() {
  const page = await browser.page(await fixture("widgets.html"));
  const report = new FillReport("test");
  return { page, report, fill: new Filler(page, report) };
}

describe("Filler", () => {
  it("fills text and reports unchanged on a second pass", async () => {
    const { page, report, fill } = await setup();
    await fill.text(
      "First name",
      [page.locator("#missing"), page.getByLabel("First Name")],
      "Alex",
    );
    await fill.text("First name", [page.getByLabel("First Name")], "Alex");
    expect(await page.locator("#first").inputValue()).toBe("Alex");
    expect(report.results.map((r) => r.status)).toEqual(["filled", "unchanged"]);
  });

  it("skips fields with no profile value or no element", async () => {
    const { page, report, fill } = await setup();
    await fill.text("Middle name", [page.locator("#first")], undefined);
    await fill.text("Nickname", [page.locator("#nope")], "A");
    expect(report.count("skipped")).toBe(2);
  });

  it("handles checkboxes and radios", async () => {
    const { page, report, fill } = await setup();
    await fill.checkbox("Agree", [page.locator("#agree")], true);
    await fill.radio("Worked here", [page.locator("#worked")], "No");
    expect(await page.locator("#agree").isChecked()).toBe(true);
    expect(await page.locator('input[value="false"]').isChecked()).toBe(true);
    expect(report.count("filled")).toBe(2);
  });

  it("chooses from a listbox button and from a search prompt", async () => {
    const { page, report, fill } = await setup();
    await fill.choose("Device", [page.locator("#device")], "Mobile");
    await fill.choose("Source", [page.locator("#source")], "LinkedIn");
    await fill.choose("Source", [page.locator("#source")], "LinkedIn");
    expect(await page.locator("#device").innerText()).toBe("Mobile");
    expect(report.results.map((r) => r.status)).toEqual(["filled", "filled", "unchanged"]);
  });

  it("reports a missing option as failed and closes the list", async () => {
    const { page, report, fill } = await setup();
    await fill.choose("Device", [page.locator("#device")], "Pager");
    expect(report.results[0]?.status).toBe("failed");
  });

  it("types month and year segments", async () => {
    const { page, fill } = await setup();
    await fill.monthYear("Start", [page.locator("#month")], [page.locator("#year")], "2025-09");
    expect(await page.locator("#month").inputValue()).toBe("09");
    expect(await page.locator("#year").inputValue()).toBe("2025");
  });

  it("uploads to a hidden file input", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apply-runner-"));
    try {
      const pdf = join(dir, "Alex Tan - CV.pdf");
      await writeFile(pdf, "%PDF-1.7");
      const { page, report, fill } = await setup();
      await fill.upload("CV", [page.locator("#file")], pdf);
      const names = await page
        .locator("#file")
        .evaluate((el) => Array.from((el as HTMLInputElement).files ?? [], (f) => f.name));
      expect(names).toEqual(["Alex Tan - CV.pdf"]);
      expect(report.results[0]?.status).toBe("filled");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does not wait on disabled buttons", async () => {
    const { page, fill } = await setup();
    await page.evaluate(() => {
      document.querySelector<HTMLButtonElement>("#device")!.disabled = true;
    });
    const started = Date.now();
    expect(await fill.click("Device", [page.locator("#device")])).toBe(false);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("refuses to click submit or next-page buttons", async () => {
    const { page, fill } = await setup();
    await expect(fill.click("Submit", [page.locator("#submit")])).rejects.toThrow(SafetyError);
    await expect(fill.click("Next", [page.locator("#next")])).rejects.toThrow(SafetyError);
  });
});
