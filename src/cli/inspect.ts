import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { openBrowser } from "../browser/session.js";
import { appPaths } from "../config/paths.js";
import { snapshotPage } from "../inspect/snapshot.js";
import { listenForKeys } from "./keys.js";

/**
 * Opens the runner's browser so the user can sign in to a portal and open
 * its apply form, then saves the form's structure (never its values) so a
 * recipe can be written for it.
 */
export async function runInspect(startUrl: string | undefined): Promise<void> {
  p.intro(pc.bgMagenta(pc.black(" apply-runner · inspect ")));
  const url = parseStartUrl(startUrl);
  if (url === null) {
    p.log.error("The start link must be an https URL.");
    process.exitCode = 1;
    return;
  }
  const paths = appPaths();
  const dir = join(paths.dataDir, "snapshots");
  await mkdir(dir, { recursive: true, mode: 0o700 });

  const spin = p.spinner();
  spin.start("Opening the browser");
  const browser = await openBrowser(paths.browserDir);
  const page = browser.pages()[0] ?? (await browser.newPage());
  if (url) await page.goto(url.href, { waitUntil: "domcontentloaded" });
  spin.stop("Browser open");

  p.log.message(
    [
      "Sign in, then open the page to capture (for example the apply form).",
      `Press ${pc.bold("s")} to save its structure. Typed values are never saved.`,
      "",
      `${pc.bold("s")} save snapshot${pc.dim("   ")}${pc.bold("q")} quit`,
    ].join("\n"),
  );

  let count = 0;
  await new Promise<void>((resolve) => {
    const finish = () => {
      stopKeys();
      resolve();
    };
    const save = async () => {
      const active = browser
        .pages()
        .filter((pg) => !pg.isClosed())
        .at(-1);
      if (!active) return;
      const snapshot = await snapshotPage(active);
      const file = join(dir, `${new URL(active.url()).hostname}-${Date.now()}.json`);
      await writeFile(file, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
      await chmod(file, 0o600);
      count++;
      const fields = snapshot.frames.reduce((n, f) => n + f.controls.length, 0);
      p.log.success(`Saved ${fields} fields from "${snapshot.title}"\n${pc.dim(file)}`);
    };
    const stopKeys = listenForKeys({
      quit: () => void browser.close(),
      s: () =>
        void save().catch((e: unknown) => {
          p.log.error(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
        }),
    });
    browser.on("close", finish);
  });
  p.outro(count ? `${count} snapshot(s) in ${dir}` : "No snapshots saved.");
}

/** undefined: no link given. null: a link that is not https. */
function parseStartUrl(raw: string | undefined): URL | undefined | null {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
