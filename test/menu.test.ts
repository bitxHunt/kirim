import { stripVTControlCharacters } from "node:util";
import { describe, expect, it } from "vitest";
import { QUIT, finishedNote, menuOptions } from "../src/cli/menu.js";
import { parseApplicationHeader } from "../src/queue/application.js";
import type { QueueEntry } from "../src/queue/queue.js";
import { toRunnable } from "../src/cli/session-data.js";

function job(company: string): NonNullable<ReturnType<typeof toRunnable>> {
  const header = parseApplicationHeader(
    [
      `company: ${company}`,
      "role: Software Engineer Intern",
      "apply: portal https://nus-talentconnect.app.kinobi.asia/jobs/1-abc-software-engineer-intern",
      "deadline: Rolling",
    ].join("\n"),
  );
  const entry: QueueEntry = {
    ...header,
    name: `${company} - Software Engineer Intern`,
    dir: `/queue/${company}`,
    documents: { extra: [] },
  };
  const runnable = toRunnable(entry);
  if (!runnable) throw new Error("fixture should be runnable");
  return runnable;
}

const plain = (s: string | undefined) => stripVTControlCharacters(s ?? "");

describe("menuOptions", () => {
  const acme = job("Acme");
  const globex = job("Globex");
  const initech = job("Initech");

  it("lists jobs in queue order and ends with Quit", () => {
    const options = menuOptions([acme, globex], new Map());
    expect(options.map((o) => o.value)).toEqual([acme, globex, QUIT]);
  });

  it("moves jobs handled this run to the bottom, marked", () => {
    const options = menuOptions(
      [acme, globex, initech],
      new Map([[acme.entry.name, "already applied"]]),
    );
    expect(options.map((o) => o.value)).toEqual([globex, initech, acme, QUIT]);
    expect(plain(options[2]?.hint)).toMatch(/^✔ already applied · /);
    expect(plain(options[0]?.hint)).not.toContain("✔");
  });
});

describe("finishedNote", () => {
  it("names the portal states that end a job", () => {
    expect(finishedNote("already-applied")).toBe("already applied");
    expect(finishedNote("submitted")).toBe("sent");
    expect(finishedNote("not-eligible")).toBe("not eligible");
    expect(finishedNote("fill:form")).toBeUndefined();
    expect(finishedNote(undefined)).toBeUndefined();
  });
});
