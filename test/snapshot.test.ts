import { describe, expect, it } from "vitest";
import { safeUrl, snapshotPage } from "../src/inspect/snapshot.js";
import { useBrowser } from "./helpers/browser.js";

const browser = useBrowser();

describe("snapshotPage", () => {
  it("keeps labels and structure but never typed values", async () => {
    const page = await browser.page(`
      <h2>Apply for this job</h2>
      <label for="n">Full name</label><input id="n" name="fullName" required />
      <div class="el-form-item"><span class="el-form-item__label">Cover letter</span>
        <textarea data-field="cover"></textarea></div>
      <input type="hidden" name="csrf" value="secret-token" />
      <button>Submit application</button>`);
    await page.fill("#n", "Alex Tan");
    await page.fill("textarea", "Dear hiring team");
    const snap = await snapshotPage(page);
    const json = JSON.stringify(snap);
    expect(json).not.toContain("Alex Tan");
    expect(json).not.toContain("Dear hiring team");
    expect(json).not.toContain("secret-token");
    const [frame] = snap.frames;
    expect(frame?.headings).toContain("Apply for this job");
    expect(frame?.controls.map((c) => c.label)).toEqual(["Full name", "Cover letter"]);
    expect(frame?.controls[0]?.required).toBe(true);
    expect(frame?.buttons.map((b) => b.label)).toContain("Submit application");
  });

  it("drops query strings from URLs", () => {
    expect(safeUrl("https://a.example/jobs/1?token=abc#x")).toBe("https://a.example/jobs/1");
  });
});

describe("snapshotPage under tsx", () => {
  it("works when compiled the way `pnpm start` compiles it", async () => {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const script = new URL("./scripts/snapshot-under-tsx.ts", import.meta.url).pathname;
    const { stdout } = await promisify(execFile)("pnpm", ["exec", "tsx", script]);
    const snap = JSON.parse(stdout) as { frames: { controls: unknown[] }[]; errors: string[] };
    expect(snap.errors).toEqual([]);
    expect(snap.frames[0]?.controls).toHaveLength(1);
  });
});
