import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { formatCsv, parseCsv } from "../util/csv.js";

/**
 * The application sheet: a CSV with one row per application. The applicant
 * (or a script) types the rows; the tool ticks `applied` and adds the time.
 * Extra columns are kept as they are.
 */

export const COLUMNS = [
  "company",
  "position",
  "payment",
  "period",
  "deadline",
  "link",
  "applied",
  /** Singapore time, `YYYY-MM-DD HH:MM`. Empty when not applied or unknown. */
  "applied_at",
  /** Why the job was dropped, e.g. `closed`. Empty for a live one. */
  "skip",
  /** The queue folder holding this job's CV and cover letter, if any. */
  "folder",
] as const;
type Column = (typeof COLUMNS)[number];

export type Application = Readonly<Record<Exclude<Column, "applied">, string>> & {
  readonly applied: boolean;
  readonly extra: Readonly<Record<string, string>>;
};

export const STATES = ["open", "applied", "skipped"] as const;
export type State = (typeof STATES)[number];

export const stateOf = (a: Application): State =>
  a.applied ? "applied" : a.skip ? "skipped" : "open";

export class StoreError extends Error {
  override readonly name = "StoreError";
}

export function newApplication(
  fields: Partial<Omit<Application, "extra">> & { readonly company: string },
): Application {
  return {
    position: "",
    payment: "",
    period: "",
    deadline: "",
    link: "",
    applied: false,
    applied_at: "",
    skip: "",
    folder: "",
    extra: {},
    ...fields,
  };
}

/** Identifies a row between reads, so the sheet may be sorted or edited meanwhile. */
export const keyOf = (a: Application): string =>
  (a.link || `${a.company}\n${a.position}`).toLowerCase();

const YES = new Set(["true", "yes", "y", "x", "1", "✔", "✓"]);
const NO = new Set(["", "false", "no", "n", "0"]);

export function parseApplications(text: string, source: string): Application[] {
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (error) {
    throw new StoreError(
      `${source} is not valid CSV: ${error instanceof Error ? error.message : String(error)}.`,
    );
  }
  const [rawHead, ...body] = rows;
  if (!rawHead) return [];
  const head = rawHead.map((h) => h.trim());
  const missing = ["company", "position", "applied"].filter((c) => !head.includes(c));
  if (missing.length) throw new StoreError(`${source} is missing columns: ${missing.join(", ")}.`);
  const extras = head.filter((h) => h && !(COLUMNS as readonly string[]).includes(h));

  const seen = new Set<string>();
  return body
    .filter((row) => row.some((cell) => cell.trim() !== ""))
    .map((row) => {
      const get = (column: string) => (row[head.indexOf(column)] ?? "").trim();
      const label = [get("company"), get("position")].filter(Boolean).join(", ");
      if (!get("company")) throw new StoreError(`${source}: a row has no company (${label}).`);
      const applied = get("applied").toLowerCase();
      if (!YES.has(applied) && !NO.has(applied)) {
        throw new StoreError(
          `${source}, ${label}: applied is "${get("applied")}". Use TRUE or FALSE.`,
        );
      }
      const application: Application = {
        company: get("company"),
        position: get("position"),
        payment: get("payment"),
        period: get("period"),
        deadline: get("deadline"),
        link: get("link"),
        applied: YES.has(applied),
        applied_at: get("applied_at"),
        skip: get("skip"),
        folder: get("folder"),
        extra: Object.fromEntries(extras.map((h) => [h, get(h)])),
      };
      const key = keyOf(application);
      if (seen.has(key)) throw new StoreError(`${source}: ${label} is listed twice.`);
      seen.add(key);
      return application;
    });
}

export function formatApplications(applications: readonly Application[]): string {
  const extras = [...new Set(applications.flatMap((a) => Object.keys(a.extra)))];
  return formatCsv([
    [...COLUMNS, ...extras],
    ...applications.map((a) => [
      ...COLUMNS.map((c) => (c === "applied" ? (a.applied ? "TRUE" : "FALSE") : a[c])),
      ...extras.map((h) => a.extra[h] ?? ""),
    ]),
  ]);
}

/**
 * Links prepared queue folders to their rows, adding rows for new ones. Only
 * empty cells are filled, so nothing typed in the sheet is ever overwritten.
 */
export function mergeFolders(
  applications: readonly Application[],
  folders: readonly Application[],
): Application[] {
  const merged = [...applications];
  for (const found of folders) {
    const i = merged.findIndex((a) => a.folder === found.folder || keyOf(a) === keyOf(found));
    const row = merged[i];
    if (!row) {
      merged.push(found);
      continue;
    }
    merged[i] = {
      ...row,
      position: row.position || found.position,
      payment: row.payment || found.payment,
      period: row.period || found.period,
      deadline: row.deadline || found.deadline,
      link: row.link || found.link,
      folder: row.folder || found.folder,
    };
  }
  return merged;
}

export async function loadApplications(file: string): Promise<Application[]> {
  try {
    return parseApplications(await readFile(file, "utf8"), file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

/** Writes atomically (temp file, then rename), readable by the owner only. */
export async function saveApplications(
  file: string,
  applications: readonly Application[],
): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, formatApplications(applications), { mode: 0o600 });
  await chmod(temp, 0o600);
  await rename(temp, file);
}

/** Changes one row. Reads the file again first, so edits made meanwhile are kept. */
export async function updateApplication(
  file: string,
  key: string,
  change: Partial<Pick<Application, "applied" | "applied_at" | "skip">>,
): Promise<void> {
  const applications = await loadApplications(file);
  if (!applications.some((a) => keyOf(a) === key)) {
    throw new StoreError(`The application is no longer in ${file}.`);
  }
  await saveApplications(
    file,
    applications.map((a) => (keyOf(a) === key ? { ...a, ...change } : a)),
  );
}
