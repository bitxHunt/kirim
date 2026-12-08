import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { join, sep } from "node:path";
import { type ApplicationHeader, parseApplicationHeader } from "./application.js";

/** Upload cap. Portals reject large files anyway, and it bounds what we send. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface QueueDocuments {
  readonly cv?: string;
  readonly coverLetter?: string;
  /** `Cover Letter.typ`, for reading the letter's text. */
  readonly coverLetterSource?: string;
  /** `Motivation.md` or `Motivation.txt`: this job's motivation text. */
  readonly motivation?: string;
  /** PDFs named on the `documents:` line that passed the safety checks. */
  readonly extra: readonly string[];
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
 * Returns the real path of `path` if it is safe to upload: a regular PDF file
 * (not a symlink), not empty, and under the size cap. Otherwise undefined.
 */
export async function uploadablePdf(path: string): Promise<string | undefined> {
  if (path.includes("\0") || !/\.pdf$/i.test(path)) return undefined;
  const info = await lstat(path).catch(() => undefined);
  if (!info?.isFile() || info.size === 0 || info.size > MAX_UPLOAD_BYTES) return undefined;
  return realpath(path);
}

/**
 * Returns the absolute path of a PDF inside `dir`, or undefined if it is not
 * safe to upload (see `uploadablePdf`) or its real path leaves `dir`.
 */
export async function safeDocument(dir: string, fileName: string): Promise<string | undefined> {
  if (fileName.includes("/")) return undefined;
  const realFile = await uploadablePdf(join(dir, fileName));
  if (!realFile) return undefined;
  const realDir = await realpath(dir);
  return realFile.startsWith(realDir + sep) ? realFile : undefined;
}

/** A plain text file directly inside `dir` (no symlinks), or undefined. */
async function textFile(dir: string, name: string): Promise<string | undefined> {
  const path = join(dir, name);
  const info = await lstat(path).catch(() => undefined);
  return info?.isFile() && info.size > 0 && info.size < 100_000 ? path : undefined;
}

async function findDocuments(
  dir: string,
  files: readonly string[],
  named: readonly string[],
): Promise<QueueDocuments> {
  const pick = async (pattern: RegExp, exclude?: RegExp) => {
    const name = files.find((f) => pattern.test(f) && !exclude?.test(f));
    return name === undefined ? undefined : safeDocument(dir, name);
  };
  const motivationName = ["Motivation.md", "Motivation.txt"].find((n) => files.includes(n));
  const [cv, coverLetter, coverLetterSource, motivation, extra] = await Promise.all([
    pick(CV_SUFFIX, COVER_SUFFIX),
    pick(COVER_SUFFIX),
    files.includes("Cover Letter.typ") ? textFile(dir, "Cover Letter.typ") : undefined,
    motivationName ? textFile(dir, motivationName) : undefined,
    Promise.all(named.map((name) => safeDocument(dir, name))),
  ]);
  return {
    ...(cv && { cv }),
    ...(coverLetter && { coverLetter }),
    ...(coverLetterSource && { coverLetterSource }),
    ...(motivation && { motivation }),
    extra: extra.filter((path): path is string => path !== undefined),
  };
}

async function readEntry(queueDir: string, name: string): Promise<QueueEntry | undefined> {
  const dir = join(queueDir, name);
  const files = await readdir(dir).catch(() => undefined);
  if (!files?.includes("Application.md")) return undefined;
  const header = parseApplicationHeader(await readFile(join(dir, "Application.md"), "utf8"));
  const documents = await findDocuments(dir, files, header.documentNames ?? []);
  return { ...header, name, dir, documents };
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
