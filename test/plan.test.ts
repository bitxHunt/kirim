import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildPlan } from "../src/plan/plan.js";
import { coverLetterBody } from "../src/queue/cover-letter.js";
import { readQueue } from "../src/queue/queue.js";
import { type Settings, defaultSettings, parseSettings } from "../src/settings/settings.js";

const LETTER = `#let company = "Acme \\"Labs\\""
#let role = "Platform Intern"
#let greeting = "Dear Hiring Team,"
#align(center)[*ALEX TAN*]
#company \\
*Re: #role*

#greeting

// ---------- Letter body ----------
I would like to apply for the #role role at #company, found on #link("https://x.example")[X].
I can start in May.

I have experience in *Python* and _Go_, and can be reached at alex\\@example.com.

Thank you for your time and consideration.

Yours sincerely, \\
Alex Tan
`;

describe("coverLetterBody", () => {
  it("returns the body as plain text, with variables filled in", () => {
    expect(coverLetterBody(LETTER)).toBe(
      'I would like to apply for the Platform Intern role at Acme "Labs", found on X. I can start in May.\n\n' +
        "I have experience in Python and Go, and can be reached at alex@example.com.",
    );
  });

  it("returns undefined without a greeting", () => {
    expect(coverLetterBody("Hello")).toBeUndefined();
  });
});

describe("settings", () => {
  it("defaults to every upload on and motivation off", () => {
    const s = defaultSettings();
    expect(s.talentconnect.resume).toBe(true);
    expect(s.talentconnect.motivation).toEqual({ source: "off" });
  });

  it("rejects a text motivation without text, and unknown keys", () => {
    expect(() => parseSettings('{"talentconnect":{"motivation":{"source":"text"}}}', "s")).toThrow(
      /motivation\.text/,
    );
    expect(() => parseSettings('{"talentconnect":{"declaration":true}}', "s")).toThrow(
      /s has problems/,
    );
  });
});

describe("buildPlan", () => {
  let queue: string;
  beforeEach(async () => {
    queue = await mkdtemp(join(tmpdir(), "apply-runner-"));
  });
  afterEach(async () => {
    await rm(queue, { recursive: true, force: true });
  });

  async function job(files: Record<string, string>) {
    const dir = join(queue, "Acme - Intern");
    await mkdir(dir);
    for (const [name, body] of Object.entries(files)) await writeFile(join(dir, name), body);
    const [entry] = await readQueue(queue);
    return entry!;
  }
  const settings = (talentconnect: object): Settings =>
    parseSettings(JSON.stringify({ talentconnect }), "test");

  it("applies the on/off switches", async () => {
    const entry = await job({
      "Application.md": "company: Acme\n",
      "A - CV.pdf": "%PDF",
      "A - Cover Letter.pdf": "%PDF",
    });
    const plan = await buildPlan("talentconnect", settings({ coverLetter: false }), entry);
    expect(plan.cv.use).toBe(true);
    expect(plan.coverLetter).toEqual({ use: false, reason: "turned off in settings" });
    expect(plan.motivation.use).toBe(false);
  });

  it("copies the cover letter body when asked", async () => {
    const entry = await job({ "Application.md": "company: Acme\n", "Cover Letter.typ": LETTER });
    const plan = await buildPlan(
      "talentconnect",
      settings({ motivation: { source: "cover-letter" } }),
      entry,
    );
    expect(plan.motivation.use && plan.motivation.value).toMatch(/^I would like to apply/);
  });

  it("lets a job's own Motivation.md and documents line win over settings", async () => {
    const entry = await job({
      "Application.md": "company: Acme\ndocuments: Transcript.pdf, ../escape.pdf\n",
      "Motivation.md": "Acme builds the tools I use every day.\n",
      "Transcript.pdf": "%PDF",
    });
    const plan = await buildPlan(
      "talentconnect",
      settings({ motivation: { source: "off" } }),
      entry,
    );
    expect(plan.motivation).toMatchObject({
      use: true,
      value: "Acme builds the tools I use every day.",
    });
    expect(plan.supportingDocuments.map((d) => d.split("/").at(-1))).toEqual(["Transcript.pdf"]);
  });

  it("warns about configured supporting files that are not safe PDFs", async () => {
    const entry = await job({ "Application.md": "company: Acme\n" });
    const plan = await buildPlan(
      "talentconnect",
      settings({ supportingDocuments: { files: [join(queue, "missing.pdf")] } }),
      entry,
    );
    expect(plan.supportingDocuments).toEqual([]);
    expect(plan.warnings[0]).toMatch(/missing\.pdf/);
  });

  it("only sends the CV on other portals", async () => {
    const entry = await job({ "Application.md": "company: Acme\n", "A - CV.pdf": "%PDF" });
    const plan = await buildPlan("workday", defaultSettings(), entry);
    expect(plan.cv.use).toBe(true);
    expect(plan.coverLetter.use).toBe(false);
  });
});
