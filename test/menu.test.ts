import { describe, expect, it } from "vitest";
import { QUIT, menuOptions } from "../src/cli/menu.js";
import { toRunnable } from "../src/cli/session-data.js";
import { newApplication } from "../src/store/applications.js";

function job(company: string): NonNullable<ReturnType<typeof toRunnable>> {
  const runnable = toRunnable(
    newApplication({
      company,
      position: "Software Engineer Intern",
      link: `https://nus-talentconnect.app.kinobi.asia/jobs/1-abc-${company}`,
    }),
  );
  if (!runnable) throw new Error("fixture should be runnable");
  return runnable;
}

describe("menuOptions", () => {
  const acme = job("Acme");
  const globex = job("Globex");

  it("lists jobs in queue order and ends with Quit", () => {
    const options = menuOptions([acme, globex]);
    expect(options.map((o) => o.value)).toEqual([acme, globex, QUIT]);
  });
});
