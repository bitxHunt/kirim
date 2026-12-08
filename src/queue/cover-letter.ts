/**
 * Pulls the body paragraphs out of a Typst cover letter, as plain text:
 * everything after the `#greeting` line up to the sign-off ("Thank you…",
 * "Yours sincerely"). Typst markup is reduced to its visible text.
 */
export function coverLetterBody(typst: string): string | undefined {
  const vars = new Map<string, string>();
  for (const m of typst.matchAll(/^#let (\w+) = "((?:[^"\\]|\\.)*)"/gm)) {
    if (m[1] && m[2] !== undefined) vars.set(m[1], m[2].replace(/\\"/g, '"'));
  }

  const lines = typst.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#greeting\b/.test(l.trim()));
  if (start === -1) return undefined;

  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const t = line.trim();
    if (/^(thank you|yours (sincerely|faithfully)|kind regards|best regards)/i.test(t)) break;
    if (t.startsWith("//")) continue;
    body.push(t);
  }

  const paragraphs = body
    .join("\n")
    .split(/\n\s*\n/)
    .map((p) => plain(p.replace(/\s*\\\s*$/gm, "").replace(/\n/g, " "), vars))
    .filter(Boolean);
  return paragraphs.length ? paragraphs.join("\n\n") : undefined;
}

function plain(markup: string, vars: ReadonlyMap<string, string>): string {
  return markup
    .replace(/#link\("[^"]*"\)\[([^\]]*)\]/g, "$1") // #link("url")[text] -> text
    .replace(/#link\("([^"]*)"\)/g, "$1")
    .replace(/#(\w+)/g, (whole, name: string) => vars.get(name) ?? whole)
    .replace(/(^|[^\\])[*_]/g, "$1") // *bold* and _italic_ markers
    .replace(/\\([@#*_$\\])/g, "$1") // escaped characters
    .replace(/\s+/g, " ")
    .trim();
}
