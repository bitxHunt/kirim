import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openApplications, readApplications } from "../src/cli/session-data.js";
import { buildPlan } from "../src/plan/plan.js";
import { type Result, ResultWatch } from "../src/runner/result-watch.js";
import { parseSettings } from "../src/settings/settings.js";
import {
  keyOf,
  loadApplications,
  parseApplications,
  updateApplication,
} from "../src/store/applications.js";
import { formatCsv, parseCsv } from "../src/util/csv.js";
import { singaporeTime } from "../src/util/dates.js";

describe("csv", () => {
  it("round-trips commas, quotes, line breaks and empty cells", () => {
    const rows = [
      ["a,b", 'say "hi"', "two\nlines", ""],
      ["", " spaced ", "é", "#tag"],
    ];
    expect(parseCsv(formatCsv(rows))).toEqual(rows);
  });

  it("accepts what spreadsheet apps save", () => {
    expect(parseCsv('\uFEFFa,b\r\n"1",2\r\n\r\n')).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("rejects an unclosed quote", () => {
    expect(() => parseCsv('a,"b\n')).toThrow(/never closed/);
  });
});

describe("singaporeTime", () => {
  it("is eight hours ahead of UTC, across midnight", () => {
    expect(singaporeTime(new Date("2026-12-31T16:05:00Z"))).toBe("2027-01-01 00:05");
  });
});

describe("application sheet", () => {
  let root: string;
  let queue: string;
  let file: string;
  const link = (id: number) => `https://nus-talentconnect.app.kinobi.asia/jobs/${id}`;

  const addFolder = async (company: string, id: number) => {
    const dir = join(queue, `${company} - Intern`);
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, "Application.md"),
      `company: ${company}\nrole: Intern\napply: portal ${link(id)}\npayment: 1,000 a month\n`,
    );
    await writeFile(join(dir, "Alex Tan - CV.pdf"), "%PDF-1.4");
  };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "kirim-sheet-"));
    queue = join(root, "Queue");
    file = join(root, "data", "applications.csv");
    await mkdir(queue);
    await mkdir(join(root, "data"));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("runs a row typed by hand, with the default CV", async () => {
    const cv = join(root, "Alex Tan - CV.pdf");
    await writeFile(cv, "%PDF-1.4");
    await writeFile(file, `company,position,link,applied\nAcme,Intern,${link(1)},\n`);
    const [job] = openApplications(await readApplications(queue, file)).runnable;
    expect(job?.recipe.id).toBe("talentconnect");
    const settings = parseSettings(JSON.stringify({ defaultCv: cv }), "test");
    expect((await buildPlan("talentconnect", settings, job!.entry)).cv).toMatchObject({
      use: true,
      value: cv,
    });
  });

  it("works without a queue folder", async () => {
    await writeFile(file, `company,position,link,applied\nAcme,Intern,${link(1)},\n`);
    expect((await readApplications(join(root, "none"), file)).applications).toHaveLength(1);
  });

  it("adds prepared folders, in a private file", async () => {
    await addFolder("Acme", 1);
    await readApplications(queue, file);
    expect(await loadApplications(file)).toMatchObject([
      { company: "Acme", payment: "1,000 a month", applied: false, folder: "Acme - Intern" },
    ]);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it("links a folder to the row typed earlier without changing what was typed", async () => {
    await writeFile(
      file,
      `company,position,payment,link,applied,notes\nAcme Pte Ltd,Intern,$900,${link(1)},FALSE,ask Mia\n`,
    );
    await addFolder("Acme", 1);
    expect((await readApplications(queue, file)).applications).toMatchObject([
      {
        company: "Acme Pte Ltd",
        payment: "$900",
        folder: "Acme - Intern",
        extra: { notes: "ask Mia" },
      },
    ]);
  });

  it("ticks one row, keeps edits made meanwhile, and drops it from the menu", async () => {
    await addFolder("Acme", 1);
    await addFolder("Globex", 2);
    const before = await readApplications(queue, file);
    const acme = before.applications.find((a) => a.company === "Acme")!;
    await writeFile(file, (await readFile(file, "utf8")).replaceAll("1,000 a month", "unpaid"));
    await updateApplication(file, keyOf(acme), { applied: true, applied_at: "2026-01-05 09:30" });

    const after = await readApplications(queue, file);
    expect(after.applications[0]).toMatchObject({
      applied: true,
      applied_at: "2026-01-05 09:30",
      payment: "unpaid",
    });
    expect(openApplications(after).runnable.map((r) => r.entry.company)).toEqual(["Globex"]);
  });

  it("refuses an unclear tick and leaves the file untouched", async () => {
    const text = "company,position,applied\nAcme,Intern,maybe\n";
    await writeFile(file, text);
    await expect(readApplications(queue, file)).rejects.toThrow(/Use TRUE or FALSE/);
    expect(await readFile(file, "utf8")).toBe(text);
  });

  it("saves formula-like cells as text and reads them back unchanged", async () => {
    const formula = '=HYPERLINK("https://example.com","Acme")';
    const cells = formatCsv([
      ["company", "position", "payment", "link", "applied", "notes"],
      [formula, "Intern", "-", link(1), "FALSE", "@Mia"],
    ]);
    await writeFile(file, cells);
    const { applications } = await readApplications(queue, file);
    expect(applications).toMatchObject([
      { company: formula, payment: "-", extra: { notes: "@Mia" } },
    ]);

    const saved = await readFile(file, "utf8");
    expect(parseCsv(saved)[1]).toEqual(expect.arrayContaining([`'${formula}`, "'-", "'@Mia"]));
    expect((await readApplications(queue, file)).applications).toEqual(applications);
    expect(await readFile(file, "utf8")).toBe(saved);
  });

  it("removes control characters from job text", () => {
    const sheet = 'company,position,applied\n\u001b[2JAc\u202eme,"Data\nIntern\u0007",\n';
    expect(parseApplications(sheet, "a.csv")).toMatchObject([
      { company: "Acme", position: "Data Intern" },
    ]);
  });

  it("reports missing columns and repeated rows", () => {
    expect(() => parseApplications("company\n", "a.csv")).toThrow(/missing columns: position/);
    const twice = "company,position,applied\nAcme,Intern,\nacme,intern,x\n";
    expect(() => parseApplications(twice, "a.csv")).toThrow(/listed twice/);
  });
});

describe("ResultWatch", () => {
  const run = async (keys: string[], showing: string) => {
    const results: Result[] = [];
    const watch = new ResultWatch(
      () => Promise.resolve(showing),
      (r) => results.push(r),
      1,
    );
    for (const key of keys) await watch.step(key);
    return { results, watch };
  };
  const now = expect.stringMatching(/^\d{4}-\d\d-\d\d \d\d:\d\d$/) as string;

  it("ticks once with the time when the form was sent", async () => {
    const { results } = await run(
      ["start:job", "fill:form", "submitted", "already-applied"],
      "already-applied",
    );
    expect(results).toEqual([{ applied: true, applied_at: now }]);
  });

  it("ticks with the time when the job page flips to applied after the form", async () => {
    const { results } = await run(["fill:form", "already-applied"], "already-applied");
    expect(results).toEqual([{ applied: true, applied_at: now }]);
  });

  it("leaves the time empty for an application sent earlier", async () => {
    const { results } = await run(["already-applied"], "already-applied");
    expect(results).toEqual([{ applied: true, applied_at: "" }]);
  });

  it("ignores a button that is only disabled while loading", async () => {
    expect((await run(["already-applied"], "start:job")).results).toEqual([]);
  });

  it("ignores sent wording before the form was open", async () => {
    expect((await run(["submitted"], "submitted")).results).toEqual([]);
  });

  it("skips a job the programme has not approved", async () => {
    expect((await run(["not-eligible"], "not-eligible")).results).toEqual([
      { skip: "not eligible" },
    ]);
  });
});
