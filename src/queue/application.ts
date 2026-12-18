import { cleanText } from "../util/text.js";

/**
 * Parses the header of an `Application.md` file: `key: value` lines at the
 * top, ending at the first blank line. Everything after it is free notes.
 *
 *   company: Example Pte Ltd
 *   role: Software Engineer Intern
 *   apply: portal https://example.wd3.myworkdayjobs.com/...
 *   deadline: Rolling
 */

export interface ApplyTarget {
  /** How to apply, e.g. `portal`, `internsg-form`, `email`. */
  readonly method: string;
  /** The apply link, when the line has one. */
  readonly url?: URL;
}

export interface ApplicationHeader {
  readonly company?: string;
  readonly role?: string;
  readonly deadline?: string;
  readonly payment?: string;
  readonly period?: string;
  readonly apply?: ApplyTarget;
  /** Extra PDFs in the job's folder to send with it (`documents: a.pdf, b.pdf`). */
  readonly documentNames?: readonly string[];
}

const HEADER_LINE = /^([a-z][a-z_-]*):\s*(.*)$/i;

export function parseApplyLine(value: string): ApplyTarget | undefined {
  const [method, ...rest] = value.trim().split(/\s+/);
  if (!method) return undefined;
  const link = rest.find((part) => /^https?:\/\//i.test(part));
  if (!link) return { method };
  try {
    return { method, url: new URL(link) };
  } catch {
    return { method };
  }
}

export function parseApplicationHeader(markdown: string): ApplicationHeader {
  const fields = new Map<string, string>();
  for (const line of markdown.split(/\r?\n/)) {
    if (line.trim() === "") break;
    const [, rawKey, value] = HEADER_LINE.exec(line) ?? [];
    if (rawKey === undefined || value === undefined) continue;
    const key = rawKey.toLowerCase();
    // First value wins: later duplicates are usually notes, not data.
    if (!fields.has(key)) fields.set(key, cleanText(value));
  }
  const apply = fields.get("apply");
  const documents = fields
    .get("documents")
    ?.split(",")
    .map((d) => d.trim())
    .filter(Boolean);
  return {
    ...optional("company", fields.get("company")),
    ...optional("role", fields.get("role")),
    ...optional("deadline", fields.get("deadline")),
    ...optional("payment", fields.get("payment")),
    ...optional("period", fields.get("period")),
    ...optional("apply", apply === undefined ? undefined : parseApplyLine(apply)),
    ...(documents?.length ? { documentNames: documents } : {}),
  };
}

/** Builds `{ key: value }` only when the value exists (exactOptionalPropertyTypes). */
function optional<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return value === undefined || value === "" ? {} : ({ [key]: value } as { [P in K]: V });
}
