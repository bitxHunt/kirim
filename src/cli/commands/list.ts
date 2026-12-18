import pc from "picocolors";
import { recipeFor, recipes } from "../../recipes/registry.js";
import { STATES, stateOf } from "../../store/applications.js";
import { table } from "../render.js";
import { linkOf, loadAll, readApplications } from "../session-data.js";

export interface ListOptions {
  readonly portal?: string;
  readonly status?: string;
  readonly supported?: boolean;
  readonly json?: boolean;
}

function usageError(message: string): void {
  console.error(message);
  process.exitCode = 2;
}

/** `apply-runner list`: the sheet as a table (or JSON for scripts). */
export async function runList(options: ListOptions): Promise<void> {
  const status = options.status ?? "open";
  if (options.portal && !recipes.some((r) => r.id === options.portal)) {
    usageError(`Unknown portal "${options.portal}". Known: ${recipes.map((r) => r.id).join(", ")}`);
    return;
  }
  if (![...STATES, "all"].includes(status)) {
    usageError(`Unknown status "${status}". Known: ${STATES.join(", ")}, all`);
    return;
  }
  const { profile, paths } = await loadAll();
  const { applications } = await readApplications(profile.queueDir, paths.applicationsFile);
  const rows = applications
    .map((application) => ({ application, portal: recipeFor(linkOf(application)) }))
    .filter(({ application }) => status === "all" || stateOf(application) === status)
    .filter(({ portal }) => !options.supported || portal !== undefined)
    .filter(({ portal }) => !options.portal || portal?.id === options.portal);

  if (options.json) {
    const data = rows.map(({ application: { extra, ...fields }, portal }) => ({
      ...fields,
      ...extra,
      portal: portal?.id ?? null,
    }));
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  if (!rows.length) {
    console.log(pc.dim("No applications match."));
    return;
  }
  const dash = pc.dim("–");
  console.log(
    table(
      ["", "Company", "Position", "Payment", "Period", "Deadline", "Portal", "Applied (SGT)"],
      rows.map(({ application: a, portal }) => [
        a.applied ? pc.green("✔") : a.skip ? pc.dim("✖") : "☐",
        truncate(a.company, 26),
        truncate(a.position, 36),
        truncate(a.payment, 18) || dash,
        truncate(a.period, 22) || dash,
        truncate(a.deadline, 16) || dash,
        portal?.name ?? pc.dim("by hand"),
        a.applied_at || (a.skip ? pc.dim(a.skip) : dash),
      ]),
    ),
  );
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
