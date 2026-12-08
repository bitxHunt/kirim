import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { join, sep } from "node:path";
import { type ApplicationHeader, parseApplicationHeader } from "./application.js";

/** Upload cap. Portals reject large files anyway, and it bounds what we send. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface QueueDocuments {
  readonly cv?: string;
  readonly coverLetter?: string;
}

export interface QueueEntry extends ApplicationHeader {
  /** Folder name, e.g. `Example Pte Ltd - Software Engineer Intern`. */
  readonly name: string;
  readonly dir: string;
  readonly documents: QueueDocuments;
}

const CV_SUFFIX = /(^|[\s-])CV\.pdf$/i;
const COVER_SUFFIX = /Cover Letter\.pdf$/i;

/**
 * Returns the absolute path of a PDF inside `dir`, or undefined if it is not
 * safe to upload: symlinks, non-files, oversized files, and anything whose
 * real path leaves `dir` are all refused.
 */
export async function safeDocument(dir: string, fileName: string): Promise<string | undefined> {
  if (fileName.includes("/") || fileName.includes("\0") || !/\.pdf$/i.test(fileName)) {
    return undefined;
  }
  const path = join(dir, fileName);
  const info = await lstat(path).catch(() => undefined);
  if (!info?.isFile() || info.size === 0 || info.size > MAX_UPLOAD_BYTES) return undefined;
  const [realDir, realFile] = await Promise.all([realpath(dir), realpath(path)]);
  return realFile.startsWith(realDir + sep) ? realFile : undefined;
}

async function findDocuments(dir: string, files: readonly string[]): Promise<QueueDocuments> {
  const pick = async (pattern: RegExp, exclude?: RegExp) => {
    const name = files.find((f) => pattern.test(f) && !exclude?.test(f));
    return name === undefined ? undefined : safeDocument(dir, name);
  };
  const [cv, coverLetter] = await Promise.all([pick(CV_SUFFIX, COVER_SUFFIX), pick(COVER_SUFFIX)]);
  return { ...(cv && { cv }), ...(coverLetter && { coverLetter }) };
}

async function readEntry(queueDir: string, name: string): Promise<QueueEntry | undefined> {
  const dir = join(queueDir, name);
  const files = await readdir(dir).catch(() => undefined);
  if (!files?.includes("Application.md")) return undefined;
  const header = parseApplicationHeader(await readFile(join(dir, "Application.md"), "utf8"));
  return { ...header, name, dir, documents: await findDocuments(dir, files) };
}

/** Lists every application folder in the queue, sorted by name. */
export async function readQueue(queueDir: string): Promise<QueueEntry[]> {
  const dirents = await readdir(queueDir, { withFileTypes: true });
  const names = dirents
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => d.name);
  const entries = await Promise.all(names.map((name) => readEntry(queueDir, name)));
  return entries
    .filter((entry): entry is QueueEntry => entry !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name));
}
