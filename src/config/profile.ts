import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { expandHome } from "./paths.js";

/** Month in `YYYY-MM` form, e.g. `2025-09`. */
const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "use YYYY-MM, e.g. 2025-09");

const text = z.string().trim().min(1);
const httpsUrl = z.url({ protocol: /^https$/ });

const experienceSchema = z.object({
  title: text,
  company: text,
  location: text.optional(),
  from: yearMonth,
  /** `present` ticks the "I currently work here" box. */
  to: z.union([yearMonth, z.literal("present")]),
  description: text.optional(),
});

const educationSchema = z.object({
  school: text,
  degree: text,
  fieldOfStudy: text.optional(),
  from: yearMonth,
  to: yearMonth,
  grade: text.optional(),
});

export const profileSchema = z
  .object({
    /** Folder holding one sub-folder per queued application. */
    queueDir: text,
    applicant: z.object({
      firstName: text,
      lastName: text,
      email: z.email(),
      phone: z.object({
        number: z.string().regex(/^[0-9 ]{6,15}$/, "digits only, no country code"),
        deviceType: text.default("Mobile"),
      }),
      address: z
        .object({
          line1: text.optional(),
          city: text.optional(),
          postalCode: text.optional(),
        })
        .default({}),
      links: z
        .object({
          linkedin: httpsUrl.optional(),
          github: httpsUrl.optional(),
          website: httpsUrl.optional(),
        })
        .default({}),
    }),
    /**
     * PDFs sent with every application where the portal has a box for extra
     * documents (e.g. testimonials). Paths may start with `~`.
     */
    extraDocuments: z.array(text).max(5).default([]),
    experience: z.array(experienceSchema).default([]),
    education: z.array(educationSchema).default([]),
    answers: z
      .object({
        /** Text typed into "How did you hear about us?" */
        howDidYouHear: text.optional(),
        /** Answer for "Have you worked for this company before?" */
        previouslyWorkedHere: z.boolean().optional(),
      })
      .default({}),
  })
  .strict();

export type Profile = z.infer<typeof profileSchema>;
export type Experience = z.infer<typeof experienceSchema>;
export type Education = z.infer<typeof educationSchema>;

export class ProfileError extends Error {
  override readonly name = "ProfileError";
}

/** Parses and validates profile JSON. Paths are expanded and made absolute. */
export function parseProfile(raw: string, source: string): Profile {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new ProfileError(`${source} is not valid JSON.`);
  }
  const result = profileSchema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new ProfileError(`${source} has problems:\n${issues}`);
  }
  return {
    ...result.data,
    queueDir: resolve(expandHome(result.data.queueDir)),
    extraDocuments: result.data.extraDocuments.map((path) => resolve(expandHome(path))),
  };
}

export interface LoadedProfile {
  readonly profile: Profile;
  /** Set when other users on this machine can read the file. */
  readonly permissionWarning?: string;
}

export async function loadProfile(file: string): Promise<LoadedProfile> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new ProfileError(
        `No profile at ${file}.\nCopy profile.example.json there and fill in your details.`,
      );
    }
    throw error;
  }
  const profile = parseProfile(raw, file);
  const { mode } = await stat(file);
  // The profile holds contact details: warn if group or others can read it.
  return (mode & 0o077) !== 0
    ? { profile, permissionWarning: `${file} is readable by other users. Run: chmod 600 "${file}"` }
    : { profile };
}
