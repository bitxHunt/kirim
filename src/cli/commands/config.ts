import { access } from "node:fs/promises";
import { resolve } from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { appPaths, expandHome } from "../../config/paths.js";
import { uploadablePdf } from "../../queue/queue.js";
import {
  type MotivationSetting,
  type Settings,
  type TalentConnectSettings,
  loadSettings,
  saveSettings,
} from "../../settings/settings.js";

type Field = "resume" | "coverLetter" | "motivation" | "supportingDocuments";

const FIELD_LABELS: Record<Field, string> = {
  resume: "Resume (the job's CV from the queue folder)",
  coverLetter: "Cover letter (from the queue folder)",
  motivation: "Motivation box",
  supportingDocuments: "Supporting documents (e.g. testimonials)",
};

/** `apply-runner config show`: the current settings as JSON. */
export async function runConfigShow(): Promise<void> {
  const { settingsFile } = appPaths();
  console.log(JSON.stringify(await loadSettings(settingsFile), null, 2));
}

/** `apply-runner config path`: where the files live. */
export function runConfigPath(): void {
  const paths = appPaths();
  console.log(`settings  ${paths.settingsFile}`);
  console.log(`profile   ${paths.profileFile}`);
  console.log(`sheet     ${paths.applicationsFile}`);
  console.log(`data      ${paths.dataDir}`);
}

/** `apply-runner config`: an interactive editor for the fill settings. */
export async function runConfigEditor(): Promise<void> {
  p.intro(pc.bgMagenta(pc.black(" apply-runner · config ")));
  const { settingsFile } = appPaths();
  const current = await loadSettings(settingsFile);
  const tc = current.talentconnect;

  p.log.info(
    `${pc.bold("TalentConnect")}. The declaration tick and Submit always stay with you.\n` +
      pc.dim("A job's own Motivation.md or `documents:` line overrides these settings."),
  );

  const enabled = await p.multiselect<Field>({
    message: "Which fields should be filled? (space to toggle, enter to confirm)",
    options: (Object.keys(FIELD_LABELS) as Field[]).map((value) => ({
      value,
      label: FIELD_LABELS[value],
    })),
    initialValues: (Object.keys(FIELD_LABELS) as Field[]).filter((f) => isOn(tc, f)),
    required: false,
  });
  if (p.isCancel(enabled)) {
    cancelled();
    return;
  }

  const motivation = enabled.includes("motivation")
    ? await askMotivation(tc.motivation)
    : ({ source: "off" } as const);
  if (motivation === undefined) {
    cancelled();
    return;
  }

  const files = enabled.includes("supportingDocuments")
    ? await askFiles(tc.supportingDocuments.files)
    : tc.supportingDocuments.files;
  if (files === undefined) {
    cancelled();
    return;
  }

  const next: Settings = {
    ...current,
    talentconnect: {
      resume: enabled.includes("resume"),
      coverLetter: enabled.includes("coverLetter"),
      motivation,
      supportingDocuments: { enabled: enabled.includes("supportingDocuments"), files },
    },
  };
  p.note(describe(next.talentconnect), "New settings");
  const ok = await p.confirm({ message: "Save these settings?" });
  if (p.isCancel(ok) || !ok) {
    cancelled();
    return;
  }
  await saveSettings(settingsFile, next);
  p.outro(`Saved to ${pc.dim(settingsFile)}`);
}

function isOn(tc: TalentConnectSettings, field: Field): boolean {
  if (field === "motivation") return tc.motivation.source !== "off";
  if (field === "supportingDocuments") return tc.supportingDocuments.enabled;
  return tc[field];
}

async function askMotivation(current: MotivationSetting): Promise<MotivationSetting | undefined> {
  const source = await p.select({
    message: "Motivation text comes from",
    initialValue: current.source === "off" ? "cover-letter" : current.source,
    options: [
      { value: "cover-letter", label: "The job's cover letter", hint: "body paragraphs" },
      { value: "text", label: "The same text for every job" },
      { value: "file", label: "A text file" },
    ],
  });
  if (p.isCancel(source)) return undefined;
  if (source === "cover-letter") return { source };

  if (source === "text") {
    const text = await p.text({
      message: "Motivation text",
      initialValue: current.source === "text" ? current.text : "",
      validate: (v) => (v?.trim() ? undefined : "Enter some text"),
    });
    return p.isCancel(text) ? undefined : { source, text: text.trim() };
  }

  const file = await p.text({
    message: "Path to the text file",
    initialValue: current.source === "file" ? current.file : "~/",
    validate: (v) => (v?.trim() ? undefined : "Enter a path"),
  });
  if (p.isCancel(file)) return undefined;
  const exists = await access(resolve(expandHome(file.trim()))).then(
    () => true,
    () => false,
  );
  if (!exists)
    p.log.warn(`${file} does not exist yet. Applications will skip the motivation until it does.`);
  return { source, file: file.trim() };
}

async function askFiles(current: readonly string[]): Promise<string[] | undefined> {
  for (;;) {
    const raw = await p.text({
      message: "Supporting PDFs (comma-separated paths, ~ allowed)",
      initialValue: current.join(", "),
      placeholder: "~/Documents/Testimonial.pdf",
    });
    if (p.isCancel(raw)) return undefined;
    const files = raw
      .split(",")
      .map((f) => f.trim())
      .filter(Boolean);
    const bad: string[] = [];
    for (const f of files) if (!(await uploadablePdf(resolve(expandHome(f))))) bad.push(f);
    if (!bad.length) return files;
    p.log.error(`Not a PDF under 10 MB (or missing): ${bad.join(", ")}`);
  }
}

function describe(tc: TalentConnectSettings): string {
  const on = (b: boolean) => (b ? pc.green("on ") : pc.dim("off"));
  const m = tc.motivation;
  const motivation =
    m.source === "off"
      ? pc.dim("off")
      : m.source === "text"
        ? `fixed text ${pc.dim(`"${m.text.slice(0, 40)}${m.text.length > 40 ? "…" : ""}"`)}`
        : m.source === "file"
          ? `file ${pc.dim(m.file)}`
          : "the job's cover letter";
  return [
    `Resume          ${on(tc.resume)}`,
    `Cover letter    ${on(tc.coverLetter)}`,
    `Motivation      ${motivation}`,
    `Supporting      ${on(tc.supportingDocuments.enabled)} ${pc.dim(tc.supportingDocuments.files.join(", "))}`,
  ].join("\n");
}

function cancelled(): void {
  p.outro("Nothing changed.");
}
