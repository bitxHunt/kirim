import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright";
import { cleanText } from "../util/text.js";
import { snapshotPage } from "./snapshot.js";

export interface SavedSnapshot {
  readonly file: string;
  readonly title: string;
  readonly fields: number;
}

/** Saves the page's form structure to `dir`, readable by the owner only. */
export async function saveSnapshot(page: Page, dir: string): Promise<SavedSnapshot> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const snapshot = await snapshotPage(page);
  const file = join(dir, `${new URL(page.url()).hostname}-${Date.now()}.json`);
  await writeFile(file, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
  await chmod(file, 0o600);
  const fields = snapshot.frames.reduce((n, f) => n + f.controls.length, 0);
  return { file, title: cleanText(snapshot.title), fields };
}
