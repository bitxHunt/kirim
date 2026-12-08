import type { ApplicationPlan } from "../../src/plan/plan.js";

/** A plan that sends the given files and nothing else. */
export function planFor(files: {
  cv?: string | undefined;
  coverLetter?: string | undefined;
  motivation?: string | undefined;
  supporting?: string[];
}): ApplicationPlan {
  const item = (value: string | undefined) =>
    value === undefined
      ? ({ use: false, reason: "not in test" } as const)
      : ({ use: true, value, origin: "test" } as const);
  return {
    cv: item(files.cv),
    coverLetter: item(files.coverLetter),
    motivation: item(files.motivation),
    supportingDocuments: files.supporting ?? [],
    warnings: [],
  };
}
