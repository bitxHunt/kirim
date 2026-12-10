import pc from "picocolors";
import { entryHint, entryLabel } from "./render.js";
import type { Runnable } from "./session-data.js";

/** What happened to a job earlier in this run, keyed by its folder name. */
export type Finished = ReadonlyMap<string, string>;

export const QUIT = Symbol("quit");

export interface MenuOption {
  readonly value: Runnable | typeof QUIT;
  readonly label: string;
  readonly hint?: string;
}

/**
 * The job menu: open jobs first in queue order, then jobs already handled in
 * this run (marked, still pickable), then Quit.
 */
export function menuOptions(candidates: readonly Runnable[], finished: Finished): MenuOption[] {
  const option = (r: Runnable): MenuOption => {
    const note = finished.get(r.entry.name);
    const hint = entryHint(r.entry, r.recipe.name);
    return note
      ? { value: r, label: pc.dim(entryLabel(r.entry)), hint: `${pc.green(`✔ ${note}`)} · ${hint}` }
      : { value: r, label: entryLabel(r.entry), hint };
  };
  const open = candidates.filter((r) => !finished.has(r.entry.name));
  const done = candidates.filter((r) => finished.has(r.entry.name));
  return [...open.map(option), ...done.map(option), { value: QUIT, label: "Quit" }];
}

/** The note to keep for a job when the portal reports it as handled. */
export function finishedNote(stepKey: string | undefined): string | undefined {
  if (stepKey === "already-applied") return "already applied";
  if (stepKey === "submitted") return "sent";
  if (stepKey === "not-eligible") return "not eligible";
  return undefined;
}
