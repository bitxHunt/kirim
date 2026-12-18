import { StoreError, keyOf, updateApplication } from "../../store/applications.js";
import { singaporeTime } from "../../util/dates.js";
import { loadAll, matchesWords, readApplications } from "../session-data.js";
import type { Result } from "../../runner/result-watch.js";

export interface MarkOptions {
  readonly at?: string;
  readonly reason?: string;
}

const WHEN = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;

function change(state: string, options: MarkOptions): Result {
  if (options.at !== undefined && !WHEN.test(options.at)) {
    throw new StoreError('--at looks like 2026-01-31 or "2026-01-31 14:05".');
  }
  switch (state) {
    case "applied":
      return { applied: true, applied_at: options.at ?? singaporeTime(), skip: "" };
    case "open":
      return { applied: false, applied_at: "", skip: "" };
    case "skipped":
      return { applied: false, applied_at: "", skip: options.reason ?? "skipped" };
    default:
      throw new StoreError(`Unknown state "${state}". Use applied, open or skipped.`);
  }
}

/** `apply-runner mark <state> <words>`: correct one row by hand. */
export async function runMark(
  state: string,
  query: readonly string[],
  options: MarkOptions,
): Promise<void> {
  const next = change(state, options);
  const { profile, paths } = await loadAll();
  const { applications } = await readApplications(profile.queueDir, paths.applicationsFile);
  const words = query.join(" ");
  const matches = applications.filter((a) =>
    matchesWords([a.company, a.position, a.folder], words),
  );
  const [match] = matches;
  if (!match) throw new StoreError(`No application matches "${words}".`);
  if (matches.length > 1) {
    throw new StoreError(
      `"${words}" matches ${matches.length} applications. Add more words:\n` +
        matches.map((a) => `  - ${a.company}, ${a.position}`).join("\n"),
    );
  }
  await updateApplication(paths.applicationsFile, keyOf(match), next);
  console.log(`${match.company}, ${match.position}: ${state}`);
}
