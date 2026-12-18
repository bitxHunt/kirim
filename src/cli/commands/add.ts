import {
  StoreError,
  keyOf,
  loadApplications,
  newApplication,
  saveApplications,
} from "../../store/applications.js";
import { appPaths } from "../../config/paths.js";
import { openWithDefaultApp } from "../open-file.js";

export interface AddOptions {
  readonly company: string;
  readonly position: string;
  readonly link?: string;
  readonly payment?: string;
  readonly period?: string;
  readonly deadline?: string;
}

/** `apply-runner add`: append one row, for scripts and AI tools that collect jobs. */
export async function runAdd(options: AddOptions): Promise<void> {
  const company = options.company.trim();
  if (!company || !options.position.trim()) {
    throw new StoreError("--company and --position cannot be empty.");
  }
  if (options.link && !/^https?:\/\/\S+$/i.test(options.link)) {
    throw new StoreError("--link must be a web address.");
  }
  const row = newApplication({ ...options, company });
  const file = appPaths().applicationsFile;
  const applications = await loadApplications(file);
  if (applications.some((a) => keyOf(a) === keyOf(row))) {
    throw new StoreError(`${row.company}, ${row.position} is already in the sheet.`);
  }
  await saveApplications(file, [...applications, row]);
  console.log(`Added ${row.company}, ${row.position}`);
}

/** `apply-runner sheet`: open the CSV in the default spreadsheet app. */
export async function runSheet(): Promise<void> {
  const file = appPaths().applicationsFile;
  const applications = await loadApplications(file);
  if (!applications.length) await saveApplications(file, applications);
  openWithDefaultApp(file);
  console.log(file);
}
