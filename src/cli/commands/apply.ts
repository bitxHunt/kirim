import { basename, join } from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import type { BrowserContext, Page } from "playwright";
import { openBrowser } from "../../browser/session.js";
import { saveSnapshot } from "../../inspect/store.js";
import { type ApplicationPlan, buildPlan } from "../../plan/plan.js";
import type { Step } from "../../recipes/types.js";
import { Assistant } from "../../runner/assistant.js";
import { listenForKeys } from "../keys.js";
import { type Finished, QUIT, finishedNote, menuOptions } from "../menu.js";
import { openWithDefaultApp } from "../open-file.js";
import { KEY_HELP, entryLabel, fieldsTable, planSummary, reportSummary } from "../render.js";
import { type Loaded, type Runnable, loadAll, matchQuery, readRunnable } from "../session-data.js";

const STEP_ICON: Record<Step["kind"], string> = {
  fill: pc.magenta("◆"),
  start: pc.magenta("◆"),
  wait: pc.yellow("◇"),
  manual: pc.yellow("◇"),
  review: pc.green("◆"),
};

export interface ApplyOptions {
  /** Skip the "Open the page?" question. */
  readonly yes?: boolean;
}

/** `apply-runner [apply] [query]`: pick (or match) a queued job and fill it, then back to the menu. */
export async function runApply(query: string | undefined, options: ApplyOptions): Promise<void> {
  p.intro(pc.bgMagenta(pc.black(" apply-runner ")));
  const loaded = await loadAll();
  loaded.warnings.forEach((w) => {
    p.log.warn(w);
  });

  const finished = new Map<string, string>();
  let browser: BrowserContext | undefined;
  let match = query;
  try {
    for (;;) {
      const chosen = await choose(loaded, match, finished);
      match = undefined; // the query picks the first job only; later rounds show the menu
      if (!chosen) break;

      const plan = await buildPlan(chosen.recipe.id, loaded.settings, chosen.entry);
      p.note(planSummary(plan), `${entryLabel(chosen.entry)} · ${chosen.recipe.name}`);
      if (!options.yes) {
        const go = await p.confirm({ message: "Open it in the browser?" });
        if (p.isCancel(go)) break;
        if (!go) continue;
      }

      const spin = p.spinner();
      spin.start(browser ? "Opening the job" : "Opening the browser");
      if (!browser) {
        const opened = await openBrowser(loaded.paths.browserDir);
        opened.on("close", () => {
          if (browser === opened) browser = undefined;
        });
        browser = opened;
      }
      const page = await jobTab(browser);
      await page.goto(chosen.url.href, { waitUntil: "domcontentloaded" });
      spin.stop("Job open");

      const outcome = await assist(browser, chosen, loaded, plan);
      if (outcome.note) finished.set(chosen.entry.name, outcome.note);
      if (outcome.next === "quit") break;
    }
  } finally {
    await browser?.close().catch(() => undefined);
  }
  p.outro(`If you submitted any, run ${pc.cyan("/apply sync")} in Claude Code to file them.`);
}

/** One tab per job: reuse the first tab, close the rest, so the old job never gets filled. */
async function jobTab(browser: BrowserContext): Promise<Page> {
  const [first, ...rest] = browser.pages();
  await Promise.all(rest.map((tab) => tab.close().catch(() => undefined)));
  return first && !first.isClosed() ? first : browser.newPage();
}

async function choose(
  loaded: Loaded,
  query: string | undefined,
  finished: Finished,
): Promise<Runnable | undefined> {
  const { entries, runnable } = await readRunnable(loaded.profile.queueDir);
  const candidates = query ? matchQuery(runnable, query) : runnable;
  if (finished.size === 0) {
    p.log.info(
      `${entries.length} queued · ${runnable.length} on a supported portal` +
        (query ? ` · ${candidates.length} match "${query}"` : ""),
    );
  }
  if (candidates.length === 0) {
    p.log.warn(
      query
        ? `No supported application matches "${query}". Try: apply-runner list`
        : "Nothing to fill.",
    );
    if (query) process.exitCode = 1;
    return undefined;
  }
  if (query && candidates.length === 1) return candidates[0];

  const choice = await p.select({
    message: "Which application?",
    options: menuOptions(candidates, finished),
  });
  if (p.isCancel(choice) || choice === QUIT) return undefined;
  return choice;
}

interface Outcome {
  /** `menu`: pick another job. `quit`: end the run. */
  readonly next: "menu" | "quit";
  /** Set when the portal said the job is already handled. */
  readonly note: string | undefined;
}

/**
 * Fills pages as the user moves through them, until they go back to the menu
 * (`m`, or closing the browser) or quit (`q`).
 */
async function assist(
  browser: BrowserContext,
  { entry, recipe }: Runnable,
  { profile, paths }: Loaded,
  plan: ApplicationPlan,
): Promise<Outcome> {
  let note: string | undefined;
  p.log.message(
    [
      "Move through the application in the browser. Each page is filled as it opens.",
      `You press ${pc.bold("Save and Continue")} and ${pc.bold("Submit")} yourself.`,
      "",
      KEY_HELP,
    ].join("\n"),
  );

  const assistant = new Assistant(
    browser,
    recipe,
    { profile, entry, plan },
    {
      onStep: (step) => {
        if (step.kind === "fill" || step.kind === "start") return;
        note = finishedNote(step.key) ?? note;
        const hint = [step.hint, finishedNote(step.key) && `Press m for the menu.`]
          .filter(Boolean)
          .join(" ");
        p.log.message(`${step.title}${hint ? pc.dim(`  ${hint}`) : ""}`, {
          symbol: STEP_ICON[step.kind],
        });
      },
      onReport: (step, report) => {
        p.log.message(`${pc.bold(step.title)}\n${reportSummary(report)}`, {
          symbol: STEP_ICON[step.kind],
        });
      },
      onError: (message) => {
        p.log.error(message);
      },
    },
  );

  const viewDocuments = () => {
    const files = [plan.cv, plan.coverLetter].flatMap((d) => (d.use ? [d.value] : []));
    if (!files.length) {
      p.log.warn("No CV or cover letter is being sent for this application.");
      return;
    }
    files.forEach(openWithDefaultApp);
    p.log.info(`Opened ${files.map((f) => basename(f)).join(" and ")}`);
  };

  const saveStructure = async () => {
    const page = assistant.currentPage() ?? browser.pages().at(-1);
    if (!page) return;
    const saved = await saveSnapshot(page, join(paths.dataDir, "snapshots"));
    p.log.success(`Saved ${saved.fields} fields from "${saved.title}"\n${pc.dim(saved.file)}`);
  };

  return new Promise<Outcome>((resolve) => {
    let ended = false;
    const finish = (next: Outcome["next"]) => {
      if (ended) return;
      ended = true;
      assistant.stop();
      stopKeys();
      browser.off("close", onClose);
      resolve({ next, note });
    };
    const onClose = () => {
      finish("menu");
    };
    const stopKeys = listenForKeys({
      quit: () => {
        finish("quit");
      },
      m: () => {
        finish("menu");
      },
      f: () => void assistant.refill(),
      v: viewDocuments,
      s: () =>
        void saveStructure().catch((e: unknown) => {
          p.log.error(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
        }),
      d: () =>
        void assistant.describeFields().then((fields) => {
          p.note(fieldsTable(fields), "Fields on this page");
        }),
    });
    browser.on("close", onClose);
    assistant.start();
  });
}
