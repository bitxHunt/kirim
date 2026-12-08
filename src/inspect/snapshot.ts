import type { Frame, Page } from "playwright";
import { PAGE_HELPERS } from "../browser/page-helpers.js";

/**
 * The structure of a form page: what a recipe needs to find fields, and
 * nothing the applicant typed. Values, file names and free page text are left
 * out on purpose; only labels, roles, names and attributes are kept.
 */
export interface Control {
  readonly tag: string;
  readonly type?: string;
  readonly role?: string;
  readonly id?: string;
  readonly name?: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly required?: boolean;
  readonly visible: boolean;
  readonly classes?: string;
  readonly dataAttributes?: Record<string, string>;
}

export interface FrameSnapshot {
  /** Origin and path only: query strings can carry tokens. */
  readonly url: string;
  readonly headings: readonly string[];
  readonly controls: readonly Control[];
  readonly buttons: readonly Control[];
}

export interface PageSnapshot {
  readonly takenAt: string;
  readonly title: string;
  readonly frames: readonly FrameSnapshot[];
  /** Frames that could not be read, with the reason. */
  readonly errors: readonly string[];
}

export function safeUrl(href: string): string {
  try {
    const url = new URL(href);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

/** Runs in the page. Must be self-contained: it is serialised into the browser. */
function collect(): Omit<FrameSnapshot, "url"> {
  const MAX_TEXT = 80;
  const clean = (s: string | null | undefined) => {
    const text = (s ?? "").replace(/\s+/g, " ").trim();
    return text ? text.slice(0, MAX_TEXT) : undefined;
  };
  const isVisible = (el: Element) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return (
      box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none"
    );
  };
  const labelOf = (el: Element): string | undefined => {
    const aria = el.getAttribute("aria-label");
    if (aria) return clean(aria);
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" ");
      if (clean(text)) return clean(text);
    }
    if ("labels" in el) {
      const labels = (el as HTMLInputElement).labels;
      if (labels?.length) return clean(Array.from(labels, (l) => l.textContent).join(" "));
    }
    // Component libraries often put the label in a nearby wrapper instead.
    const wrapper = el.closest(
      "[class*='form-item'], [class*='field'], [class*='input'], fieldset",
    );
    const near = wrapper?.querySelector("label, legend, [class*='label']");
    return near && near !== el ? clean(near.textContent) : undefined;
  };
  const describe = (el: Element) => {
    const data: Record<string, string> = {};
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.startsWith("data-") && !/value|token|user|email/i.test(attr.name)) {
        data[attr.name] = attr.value.slice(0, MAX_TEXT);
      }
    }
    const entry: Record<string, unknown> = {
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute("type") ?? undefined,
      role: el.getAttribute("role") ?? undefined,
      id: el.id || undefined,
      name: el.getAttribute("name") ?? undefined,
      label: labelOf(el),
      placeholder: clean(el.getAttribute("placeholder")),
      required:
        el.hasAttribute("required") || el.getAttribute("aria-required") === "true" || undefined,
      visible: isVisible(el),
      classes: clean(el.getAttribute("class")),
      dataAttributes: Object.keys(data).length ? data : undefined,
    };
    return Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== undefined));
  };

  const controls = Array.from(
    document.querySelectorAll(
      "input:not([type=hidden]), textarea, select, [contenteditable=true], [role=combobox], [role=listbox], [role=radiogroup], [role=checkbox], [role=switch]",
    ),
  ).map(describe);
  const buttons = Array.from(
    document.querySelectorAll("button, [role=button], a[href], input[type=submit]"),
  )
    .filter(isVisible)
    .map((el) => ({ ...describe(el), label: clean(el.textContent) ?? labelOf(el) }))
    .filter((b) => b.label);
  const headings = Array.from(
    document.querySelectorAll("h1, h2, h3, h4, [role=dialog] [class*='title']"),
  )
    .filter(isVisible)
    .map((h) => clean(h.textContent))
    .filter((h): h is string => Boolean(h));
  // The describe() objects match Control; the compiler cannot see that through fromEntries.
  return { headings, controls, buttons } as unknown as Omit<FrameSnapshot, "url">;
}

async function snapshotFrame(frame: Frame): Promise<FrameSnapshot | string> {
  try {
    await frame.evaluate(PAGE_HELPERS);
    const data = await frame.evaluate(collect);
    return { url: safeUrl(frame.url()), ...data };
  } catch (error) {
    const reason = error instanceof Error ? (error.message.split("\n")[0] ?? "") : String(error);
    return `${safeUrl(frame.url()) || "(frame)"}: ${reason}`;
  }
}

export async function snapshotPage(page: Page): Promise<PageSnapshot> {
  const results = await Promise.all(page.frames().map(snapshotFrame));
  return {
    takenAt: new Date().toISOString(),
    title: await page.title(),
    frames: results.filter(
      (f): f is FrameSnapshot =>
        typeof f !== "string" && (f.controls.length > 0 || f.buttons.length > 0),
    ),
    errors: results.filter((f): f is string => typeof f === "string"),
  };
}
