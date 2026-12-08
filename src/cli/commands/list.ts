import pc from "picocolors";
import { recipes } from "../../recipes/registry.js";
import { table } from "../render.js";
import { loadAll, readRunnable, toRunnable } from "../session-data.js";

export interface ListOptions {
  readonly portal?: string;
  readonly all?: boolean;
  readonly json?: boolean;
}

/** `apply-runner list`: the queue as a table (or JSON for scripts). */
export async function runList(options: ListOptions): Promise<void> {
  if (options.portal && !recipes.some((r) => r.id === options.portal)) {
    console.error(
      `Unknown portal "${options.portal}". Known: ${recipes.map((r) => r.id).join(", ")}`,
    );
    process.exitCode = 2;
    return;
  }
  const { profile } = await loadAll();
  const { entries } = await readRunnable(profile.queueDir);
  const rows = entries
    .map((entry) => ({ entry, portal: toRunnable(entry)?.recipe }))
    .filter(({ portal }) => (options.all ? true : portal !== undefined))
    .filter(({ portal }) => !options.portal || portal?.id === options.portal);

  if (options.json) {
    const data = rows.map(({ entry, portal }) => ({
      name: entry.name,
      company: entry.company ?? null,
      role: entry.role ?? null,
      deadline: entry.deadline ?? null,
      portal: portal?.id ?? null,
      url: entry.apply?.url?.href ?? null,
      cv: Boolean(entry.documents.cv),
      coverLetter: Boolean(entry.documents.coverLetter),
    }));
    console.log(JSON.stringify(data, null, 2));
    return;
  }

  if (!rows.length) {
    console.log(pc.dim("Nothing in the queue matches."));
    return;
  }
  const yes = (b: boolean) => (b ? pc.green("✔") : pc.dim("–"));
  console.log(
    table(
      ["Company", "Role", "Portal", "Deadline", "CV", "CL"],
      rows.map(({ entry, portal }) => [
        truncate(entry.company ?? entry.name, 32),
        truncate(entry.role ?? "", 44),
        portal ? portal.name : pc.dim(entry.apply?.method ?? "?"),
        entry.deadline ?? pc.dim("–"),
        yes(Boolean(entry.documents.cv)),
        yes(Boolean(entry.documents.coverLetter)),
      ]),
    ),
  );
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
