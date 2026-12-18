import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { expandHome } from "../config/paths.js";

/**
 * How applications are filled, per portal. Separate from the profile (who the
 * applicant is): this file says which optional fields to fill and with what.
 * Every key has a default, so a missing file means "defaults".
 */

const text = z.string().trim().min(1);

export const MOTIVATION_SOURCES = ["off", "cover-letter", "text", "file"] as const;

const motivationSchema = z
  .discriminatedUnion("source", [
    /** Leave the box empty. */
    z.object({ source: z.literal("off") }),
    /** The body paragraphs of the job's own cover letter. */
    z.object({ source: z.literal("cover-letter") }),
    /** The same text for every job. */
    z.object({ source: z.literal("text"), text }),
    /** Text read from a file (plain text or Markdown). */
    z.object({ source: z.literal("file"), file: text }),
  ])
  .default({ source: "off" });

const talentConnectSchema = z
  .object({
    resume: z.boolean().default(true),
    coverLetter: z.boolean().default(true),
    motivation: motivationSchema,
    supportingDocuments: z
      .object({
        enabled: z.boolean().default(true),
        /** PDFs sent with every application. Paths may start with `~`. */
        files: z.array(text).max(5).default([]),
      })
      .strict()
      .default({ enabled: true, files: [] }),
  })
  .strict();

export const settingsSchema = z
  .object({
    /** CV sent when a job has no CV of its own. May start with `~`. */
    defaultCv: text.optional(),
    talentconnect: talentConnectSchema.default(talentConnectSchema.parse({})),
  })
  .strict();

export type Settings = z.infer<typeof settingsSchema>;
export type TalentConnectSettings = Settings["talentconnect"];
export type MotivationSetting = TalentConnectSettings["motivation"];

export class SettingsError extends Error {
  override readonly name = "SettingsError";
}

export const defaultSettings = (): Settings => settingsSchema.parse({});

export function parseSettings(raw: string, source: string): Settings {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new SettingsError(`${source} is not valid JSON.`);
  }
  const result = settingsSchema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new SettingsError(
      `${source} has problems:\n${issues}\nFix it, or run: apply-runner config`,
    );
  }
  return result.data;
}

export async function loadSettings(file: string): Promise<Settings> {
  try {
    return parseSettings(await readFile(file, "utf8"), file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return defaultSettings();
    throw error;
  }
}

/** Writes atomically (temp file, then rename), readable by the owner only. */
export async function saveSettings(file: string, settings: Settings): Promise<void> {
  const valid = settingsSchema.parse(settings);
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, `${JSON.stringify(valid, null, 2)}\n`, { mode: 0o600 });
  await chmod(temp, 0o600);
  await rename(temp, file);
}

/** Absolute paths for the configured supporting documents. */
export const supportingFiles = (s: TalentConnectSettings): string[] =>
  s.supportingDocuments.files.map((f) => resolve(expandHome(f)));
