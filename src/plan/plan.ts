import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expandHome } from "../config/paths.js";
import { coverLetterBody } from "../queue/cover-letter.js";
import { type QueueEntry, uploadablePdf } from "../queue/queue.js";
import { type Settings, supportingFiles } from "../settings/settings.js";

/** One planned field: used with a value, or not used and why. */
export type Planned<T> =
  | { readonly use: true; readonly value: T; readonly origin: string }
  | { readonly use: false; readonly reason: string };

/** Exactly what one application will send, decided before the browser opens. */
export interface ApplicationPlan {
  readonly cv: Planned<string>;
  readonly coverLetter: Planned<string>;
  readonly motivation: Planned<string>;
  readonly supportingDocuments: readonly string[];
  /** Problems found while planning, e.g. a configured file that is missing. */
  readonly warnings: readonly string[];
}

const use = <T>(value: T, origin: string): Planned<T> => ({ use: true, value, origin });
const skip = (reason: string): Planned<never> => ({ use: false, reason });

/** Motivation text is capped: portals limit the box, and it bounds what we send. */
export const MAX_MOTIVATION_CHARS = 4_000;

/**
 * Combines the portal settings with the job's own files. A job's own
 * `Motivation.md` or `documents:` line always wins over the settings.
 */
export async function buildPlan(
  recipeId: string,
  settings: Settings,
  entry: QueueEntry,
): Promise<ApplicationPlan> {
  const docs = entry.documents;
  const warnings: string[] = [];
  const file = (path: string | undefined, label: string) =>
    path ? use(path, "queue folder") : skip(`no ${label} PDF for this job`);
  const cv = docs.cv ? file(docs.cv, "CV") : await planDefaultCv(settings, warnings);

  if (recipeId !== "talentconnect") {
    // Other portals take only the CV for now.
    return {
      cv,
      coverLetter: skip("not used on this portal"),
      motivation: skip("not used on this portal"),
      supportingDocuments: [],
      warnings,
    };
  }

  const tc = settings.talentconnect;
  const supporting: string[] = [];
  if (tc.supportingDocuments.enabled) {
    for (const path of supportingFiles(tc)) {
      const ok = await uploadablePdf(path);
      if (ok) supporting.push(ok);
      else warnings.push(`Supporting document skipped (not a PDF under 10 MB): ${path}`);
    }
  }
  supporting.push(...docs.extra);

  return {
    cv: tc.resume ? cv : skip("turned off in settings"),
    coverLetter: tc.coverLetter
      ? file(docs.coverLetter, "cover letter")
      : skip("turned off in settings"),
    motivation: await planMotivation(settings, entry, warnings),
    supportingDocuments: [...new Set(supporting)],
    warnings,
  };
}

async function planDefaultCv(settings: Settings, warnings: string[]): Promise<Planned<string>> {
  if (!settings.defaultCv) return skip("no CV PDF for this job, and no defaultCv in settings");
  const path = await uploadablePdf(resolve(expandHome(settings.defaultCv)));
  if (path) return use(path, "defaultCv in settings");
  warnings.push(`Default CV skipped (not a PDF under 10 MB): ${settings.defaultCv}`);
  return skip("default CV not usable");
}

async function planMotivation(
  settings: Settings,
  entry: QueueEntry,
  warnings: string[],
): Promise<Planned<string>> {
  const fromFile = async (path: string, origin: string) => {
    const text = (await readFile(path, "utf8").catch(() => "")).trim();
    if (!text) {
      warnings.push(`Motivation file is empty or unreadable: ${path}`);
      return skip("motivation file is empty");
    }
    return use(text.slice(0, MAX_MOTIVATION_CHARS), origin);
  };

  if (entry.documents.motivation)
    return fromFile(entry.documents.motivation, "Motivation file in queue folder");

  const setting = settings.talentconnect.motivation;
  switch (setting.source) {
    case "off":
      return skip("turned off in settings");
    case "text":
      return use(setting.text.slice(0, MAX_MOTIVATION_CHARS), "fixed text in settings");
    case "file":
      return fromFile(resolve(expandHome(setting.file)), "file in settings");
    case "cover-letter": {
      const source = entry.documents.coverLetterSource;
      const body = source ? coverLetterBody(await readFile(source, "utf8")) : undefined;
      if (!body) return skip("no cover letter text to copy");
      return use(body.slice(0, MAX_MOTIVATION_CHARS), "cover letter body");
    }
  }
}
