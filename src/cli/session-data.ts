import { type AppPaths, appPaths } from "../config/paths.js";
import { type Profile, loadProfile } from "../config/profile.js";
import { type QueueEntry, readQueue } from "../queue/queue.js";
import { recipeFor } from "../recipes/registry.js";
import type { Recipe } from "../recipes/types.js";
import {
  type Application,
  formatApplications,
  keyOf,
  loadSheet,
  mergeFolders,
  newApplication,
  saveApplications,
  stateOf,
} from "../store/applications.js";
import { type Settings, loadSettings } from "../settings/settings.js";

/** An application that a recipe can fill. */
export interface Runnable {
  /** The application's row in the sheet (see `keyOf`). */
  readonly key: string;
  readonly entry: QueueEntry;
  readonly recipe: Recipe;
  readonly url: URL;
}

export interface Loaded {
  readonly paths: AppPaths;
  readonly profile: Profile;
  readonly settings: Settings;
  readonly warnings: readonly string[];
}

/** Loads profile and settings once per command. */
export async function loadAll(): Promise<Loaded> {
  const paths = appPaths();
  const [{ profile, permissionWarning }, settings] = await Promise.all([
    loadProfile(paths.profileFile),
    loadSettings(paths.settingsFile),
  ]);
  return { paths, profile, settings, warnings: permissionWarning ? [permissionWarning] : [] };
}

export function linkOf({ link }: Application): URL | undefined {
  return URL.canParse(link) ? new URL(link) : undefined;
}

/** Pairs a row with its portal and prepared folder. A row without a folder still runs. */
export function toRunnable(
  application: Application,
  entries: readonly QueueEntry[] = [],
): Runnable | undefined {
  const url = linkOf(application);
  const recipe = recipeFor(url);
  if (!recipe || !url) return undefined;
  const prepared = entries.find((e) => e.name === application.folder);
  const entry: QueueEntry = {
    name: application.folder || `${application.company} - ${application.position}`,
    dir: prepared?.dir ?? "",
    documents: prepared?.documents ?? { extra: [] },
    company: application.company,
    role: application.position,
    deadline: application.deadline,
  };
  return { key: keyOf(application), entry, recipe, url };
}

const fromFolder = (entry: QueueEntry): Application =>
  newApplication({
    company: entry.company ?? entry.name,
    position: entry.role ?? "",
    payment: entry.payment ?? "",
    period: entry.period ?? "",
    deadline: entry.deadline ?? "",
    link: entry.apply?.url?.href ?? "",
    folder: entry.name,
  });

export interface Applications {
  readonly entries: readonly QueueEntry[];
  readonly applications: readonly Application[];
}

/** Reads the sheet, adding any prepared queue folder it does not list yet. */
export async function readApplications(queueDir: string, file: string): Promise<Applications> {
  const [entries, sheet] = await Promise.all([
    readQueue(queueDir).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; // folders are optional
      throw error;
    }),
    loadSheet(file),
  ]);
  const stored = sheet.applications;
  const applications = mergeFolders(stored, entries.map(fromFolder));
  const changed = formatApplications(applications) !== formatApplications(stored);
  if (changed || sheet.hasFormulas) {
    await saveApplications(file, applications);
  }
  return { entries, applications };
}

/** The applications still to send, and the ones among them a recipe can fill. */
export function openApplications({ entries, applications }: Applications) {
  const open = applications.filter((a) => stateOf(a) === "open");
  return { open, runnable: open.flatMap((a) => toRunnable(a, entries) ?? []) };
}

/** True when every word of `query` appears in the fields, ignoring case. */
export function matchesWords(fields: readonly (string | undefined)[], query: string): boolean {
  const haystack = fields.join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/**
 * Case-insensitive match on folder name, company and role. Every word of the
 * query must appear, so `acme software` finds "Acme - Software Engineer Intern".
 */
export function matchQuery(entries: readonly Runnable[], query: string): Runnable[] {
  return entries.filter(({ entry }) =>
    matchesWords([entry.name, entry.company, entry.role], query),
  );
}
