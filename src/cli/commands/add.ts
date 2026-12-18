import {
  StoreError,
  keyOf,
  loadApplications,
  loadSheet,
  newApplication,
  saveApplications,
} from "../../store/applications.js";
import { appPaths } from "../../config/paths.js";
import { cleanText } from "../../util/text.js";
import { openWithDefaultApp } from "../open-file.js";

export interface AddOptions {
  readonly company: string;
  readonly position: string;
  readonly link?: string;
  readonly payment?: string;
  readonly period?: string;
  readonly deadline?: string;
}

/** `kirim add`: append one row, for scripts and AI tools that collect jobs. */
export async function runAdd(raw: AddOptions): Promise<void> {
  const options = Object.fromEntries(
    Object.entries(raw).map(([name, value]) => [name, cleanText(value as string)]),
  ) as unknown as AddOptions;
  if (!options.company || !options.position) {
    throw new StoreError("--company and --position cannot be empty.");
  }
  if (options.link && !/^https?:\/\/\S+$/i.test(options.link)) {
    throw new StoreError("--link must be a web address.");
  }
  const row = newApplication(options);
  const file = appPaths().applicationsFile;
  const applications = await loadApplications(file);
  if (applications.some((a) => keyOf(a) === keyOf(row))) {
    throw new StoreError(`${row.company}, ${row.position} is already in the sheet.`);
  }
  await saveApplications(file, [...applications, row]);
  console.log(`Added ${row.company}, ${row.position}`);
}

/** `kirim sheet`: open the CSV in the default spreadsheet app. */
export async function runSheet(): Promise<void> {
  const file = appPaths().applicationsFile;
  const { applications, hasFormulas } = await loadSheet(file);
  if (!applications.length || hasFormulas) await saveApplications(file, applications);
  openWithDefaultApp(file);
  console.log(file);
}
