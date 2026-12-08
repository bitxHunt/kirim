import { type AppPaths, appPaths } from "../config/paths.js";
import { type Profile, loadProfile } from "../config/profile.js";
import { type QueueEntry, readQueue } from "../queue/queue.js";
import { recipeFor } from "../recipes/registry.js";
import type { Recipe } from "../recipes/types.js";
import { type Settings, loadSettings } from "../settings/settings.js";

/** A queued application that a recipe can fill. */
export interface Runnable {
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

export function toRunnable(entry: QueueEntry): Runnable | undefined {
  const url = entry.apply?.url;
  const recipe = recipeFor(url);
  return recipe && url ? { entry, recipe, url } : undefined;
}

export async function readRunnable(queueDir: string) {
  const entries = await readQueue(queueDir);
  const runnable = entries.flatMap((e) => toRunnable(e) ?? []);
  return { entries, runnable };
}

/**
 * Case-insensitive match on folder name, company and role. Every word of the
 * query must appear, so `iarc software` finds "IARC - Software Engineer Intern".
 */
export function matchQuery(entries: readonly Runnable[], query: string): Runnable[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter(({ entry }) => {
    const haystack = [entry.name, entry.company, entry.role].join(" ").toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}
