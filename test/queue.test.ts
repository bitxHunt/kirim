import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseApplicationHeader, parseApplyLine } from "../src/queue/application.js";
import { readQueue, safeDocument } from "../src/queue/queue.js";

describe("parseApplicationHeader", () => {
  it("reads header fields up to the first blank line", () => {
    const header = parseApplicationHeader(
      [
        "company: Acme Corp",
        "role: Platform Intern",
        "apply: portal https://acme.wd3.myworkdayjobs.com/en-US/Careers/job/X_1",
        "deadline: Rolling",
        "",
        "apply: email later notes must not win",
      ].join("\n"),
    );
    expect(header.company).toBe("Acme Corp");
    expect(header.apply?.method).toBe("portal");
    expect(header.apply?.url?.hostname).toBe("acme.wd3.myworkdayjobs.com");
  });

  it("removes control characters from values", () => {
    expect(parseApplicationHeader("company: \u001b[31mAcme\u001b[0m\n").company).toBe("Acme");
  });

  it("handles apply lines without a link", () => {
    expect(parseApplyLine("email")).toEqual({ method: "email" });
    expect(parseApplyLine("portal not-a-url")).toEqual({ method: "portal" });
  });
});

describe("readQueue", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "kirim-"));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function entry(name: string, files: Record<string, string>) {
    const dir = join(root, name);
    await mkdir(dir);
    await Promise.all(Object.entries(files).map(([f, body]) => writeFile(join(dir, f), body)));
    return dir;
  }

  it("finds the CV and cover letter PDFs", async () => {
    await entry("Acme - Intern", {
      "Application.md": "company: Acme\napply: portal https://acme.wd1.myworkdayjobs.com/x\n",
      "Alex Tan - CV.pdf": "%PDF-1.7",
      "Alex Tan - Cover Letter.pdf": "%PDF-1.7",
      "Text CV.md": "not a pdf",
    });
    await entry("No Application", { "notes.md": "x" });

    const [only, ...rest] = await readQueue(root);
    expect(rest).toHaveLength(0);
    expect(only?.documents.cv).toMatch(/Alex Tan - CV\.pdf$/);
    expect(only?.documents.coverLetter).toMatch(/Cover Letter\.pdf$/);
  });

  it("refuses symlinks, empty files and path tricks", async () => {
    const outside = join(root, "secret.pdf");
    await writeFile(outside, "%PDF");
    const dir = await entry("Acme - Intern", {
      "Application.md": "company: Acme\n",
      "empty.pdf": "",
    });
    await symlink(outside, join(dir, "Linked - CV.pdf"));

    expect(await safeDocument(dir, "Linked - CV.pdf")).toBeUndefined();
    expect(await safeDocument(dir, "empty.pdf")).toBeUndefined();
    expect(await safeDocument(dir, "../secret.pdf")).toBeUndefined();
    const [acme] = await readQueue(root);
    expect(acme?.documents.cv).toBeUndefined();
  });
});
