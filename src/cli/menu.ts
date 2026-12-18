import { entryHint, entryLabel } from "./render.js";
import type { Runnable } from "./session-data.js";

export const QUIT = Symbol("quit");

export interface MenuOption {
  readonly value: Runnable | typeof QUIT;
  readonly label: string;
  readonly hint?: string;
}

/** The job menu: jobs still to send in sheet order, then Quit. */
export function menuOptions(candidates: readonly Runnable[]): MenuOption[] {
  return [
    ...candidates.map((r) => ({
      value: r,
      label: entryLabel(r.entry),
      hint: entryHint(r.entry, r.recipe.name),
    })),
    { value: QUIT, label: "Quit" },
  ];
}
