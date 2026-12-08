import { basename } from "node:path";
import pc from "picocolors";
import type { FillReport } from "../fill/report.js";
import type { QueueEntry } from "../queue/queue.js";
import type { FieldInfo } from "../runner/assistant.js";

const tick = pc.green("✔");
const cross = pc.red("✖");
const warn = pc.yellow("▲");

export function entryLabel(entry: QueueEntry): string {
  return entry.company && entry.role ? `${entry.company} ${pc.dim("·")} ${entry.role}` : entry.name;
}

export function entryHint(entry: QueueEntry, portal: string): string {
  const parts = [portal];
  if (entry.deadline) parts.push(`due ${entry.deadline}`);
  parts.push(entry.documents.cv ? "CV" : "no CV");
  if (entry.documents.coverLetter) parts.push("cover letter");
  return parts.join(" · ");
}

export function documentsSummary(entry: QueueEntry, extras: readonly string[]): string {
  const line = (label: string, path: string | undefined, note: string) =>
    path ? `${tick} ${label}  ${pc.dim(basename(path))}` : `${warn} ${label}  ${pc.dim(note)}`;
  return [
    line("CV", entry.documents.cv, "none found: upload one yourself"),
    line("Cover letter", entry.documents.coverLetter, "none (fine if the portal does not ask)"),
    ...extras.map((path) => line("Extra", path, "")),
  ].join("\n");
}

/** One summary line, then only the fields that need the user. */
export function reportSummary(report: FillReport): string {
  const counts = [
    report.count("filled") && pc.green(`${report.count("filled")} filled`),
    report.count("unchanged") && `${report.count("unchanged")} already set`,
    report.count("skipped") && pc.dim(`${report.count("skipped")} skipped`),
    report.count("failed") && pc.red(`${report.count("failed")} failed`),
  ].filter(Boolean);
  const lines = [counts.length ? counts.join(pc.dim(" · ")) : pc.dim("nothing to fill")];
  for (const r of report.attention) {
    const icon = r.status === "failed" ? cross : warn;
    lines.push(`${icon} ${r.field}${r.detail ? pc.dim(`  ${r.detail}`) : ""}`);
  }
  const notFound = report.results.filter(
    (r) => r.status === "skipped" && r.detail === "not on this page",
  );
  if (notFound.length) {
    lines.push(pc.dim(`not on this form: ${notFound.map((r) => r.field).join(", ")}`));
  }
  return lines.join("\n");
}

export function fieldsTable(fields: readonly FieldInfo[]): string {
  if (!fields.length) return pc.dim("No Workday form fields on this page.");
  const width = Math.min(40, Math.max(...fields.map((f) => f.label.length)));
  return fields
    .map(
      (f) =>
        `${f.label.slice(0, width).padEnd(width)}  ${pc.cyan(f.control.padEnd(16))} ${pc.dim(f.field)}`,
    )
    .join("\n");
}

export const KEY_HELP = [
  `${pc.bold("f")} fill again`,
  `${pc.bold("v")} view CV + cover letter`,
  `${pc.bold("s")} save page structure`,
  `${pc.bold("d")} list fields`,
  `${pc.bold("q")} quit`,
].join(pc.dim("   "));
