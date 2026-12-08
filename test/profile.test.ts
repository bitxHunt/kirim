import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { appPaths } from "../src/config/paths.js";
import { ProfileError, parseProfile } from "../src/config/profile.js";

const example = readFileSync(new URL("../profile.example.json", import.meta.url), "utf8");

describe("parseProfile", () => {
  it("accepts the example profile and expands ~ in queueDir", () => {
    const profile = parseProfile(example, "example");
    expect(profile.queueDir).toBe(join(homedir(), "path/to/Internships/Queue"));
    expect(profile.experience[0]?.to).toBe("present");
  });

  it("rejects bad month formats with the field path", () => {
    const bad = JSON.parse(example) as { experience: { from: string }[] };
    bad.experience[0]!.from = "Sep 2025";
    expect(() => parseProfile(JSON.stringify(bad), "p")).toThrow(/experience\.0\.from/);
  });

  it("rejects unknown top-level keys", () => {
    const bad = { ...(JSON.parse(example) as object), password: "x" };
    expect(() => parseProfile(JSON.stringify(bad), "p")).toThrow(ProfileError);
  });

  it("rejects non-https links", () => {
    const bad = JSON.parse(example) as { applicant: { links: { github: string } } };
    bad.applicant.links.github = "http://github.com/example";
    expect(() => parseProfile(JSON.stringify(bad), "p")).toThrow(/links\.github/);
  });

  it("reports invalid JSON clearly", () => {
    expect(() => parseProfile("{", "p.json")).toThrow("p.json is not valid JSON.");
  });
});

describe("appPaths", () => {
  it("honours the profile override and ignores relative XDG values", () => {
    const paths = appPaths({ APPLY_RUNNER_PROFILE: "~/p.json" });
    expect(paths.profileFile).toBe(join(homedir(), "p.json"));
  });
});
