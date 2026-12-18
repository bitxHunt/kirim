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
import { QUIT, menuOptions } from "../menu.js";
import { openWithDefaultApp } from "../open-file.js";
import { KEY_HELP, entryLabel, fieldsTable, planSummary, reportSummary } from "../render.js";
import {
  type Loaded,
  type Runnable,
  loadAll,
  matchQuery,
  openApplications,
  readApplications,
} from "../session-data.js";
import { type Result, ResultWatch } from "../../runner/result-watch.js";
import { updateApplication } from "../../store/applications.js";
import { singaporeTime } from "../../util/dates.js";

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

  let firstRound = true;
  let browser: BrowserContext | undefined;
  let match = query;
  try {
    for (;;) {
      const chosen = await choose(loaded, match, firstRound);
      firstRound = false;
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
      if (outcome.askIfSent) await askIfSent(loaded.paths.applicationsFile, chosen);
      if (outcome.next === "quit") break;
    }
  } finally {
    await browser?.close().catch(() => undefined);
  }
  p.outro(`Sheet: ${pc.dim(loaded.paths.applicationsFile)}`);
}

/** Fallback for when the form was open but the portal's confirmation was not recognised. */
async function askIfSent(file: string, { key, entry }: Runnable): Promise<void> {
  const sent = await p.confirm({
    message: `Did you submit ${entryLabel(entry)}?`,
    initialValue: false,
  });
  if (p.isCancel(sent) || !sent) return;
  await saveResult(file, key, { applied: true, applied_at: singaporeTime() });
}

/** Updates the sheet. A failed save is shown, not thrown, so the browser stays open. */
async function saveResult(file: string, key: string, result: Result): Promise<void> {
  try {
    await updateApplication(file, key, result);
    const when = result.applied_at ? ` at ${result.applied_at} (Singapore time)` : "";
    p.log.success(result.applied ? `Ticked as applied${when}` : `Skipped: ${result.skip ?? ""}`);
  } catch (error) {
    p.log.error(`Could not update the sheet: ${error instanceof Error ? error.message : "?"}`);
  }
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
  firstRound: boolean,
): Promise<Runnable | undefined> {
  const { open, runnable } = openApplications(
    await readApplications(loaded.profile.queueDir, loaded.paths.applicationsFile),
  );
  const candidates = query ? matchQuery(runnable, query) : runnable;
  if (firstRound) {
    p.log.info(
      `${open.length} to send · ${runnable.length} on a supported portal` +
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
    options: menuOptions(candidates),
  });
  if (p.isCancel(choice) || choice === QUIT) return undefined;
  return choice;
}

interface Outcome {
  /** `menu`: pick another job. `quit`: end the run. */
  readonly next: "menu" | "quit";
  /** The form was open, but nothing showed whether it was sent. */
  readonly askIfSent: boolean;
}

/**
 * Fills pages as the user moves through them, until they go back to the menu
 * (`m`, or closing the browser) or quit (`q`).
 */
async function assist(
  browser: BrowserContext,
  { key, entry, recipe }: Runnable,
  { profile, paths }: Loaded,
  plan: ApplicationPlan,
): Promise<Outcome> {
  p.log.message(
    [
      "Move through the application in the browser. Each page is filled as it opens.",
      `You press ${pc.bold("Save and Continue")} and ${pc.bold("Submit")} yourself.`,
      "",
      KEY_HELP,
    ].join("\n"),
  );

  let saving: Promise<void> | undefined;
  const watch = new ResultWatch(
    async () => {
      const page = assistant.currentPage();
      return page && (await recipe.detectStep(page))?.key;
    },
    (result) => {
      saving = saveResult(paths.applicationsFile, key, result);
    },
  );

  const assistant: Assistant = new Assistant(
    browser,
    recipe,
    { profile, entry, plan },
    {
      onStep: (step) => {
        void watch.step(step.key);
        if (step.kind === "fill" || step.kind === "start") return;
        p.log.message(`${step.title}${step.hint ? pc.dim(`  ${step.hint}`) : ""}`, {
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
      watch.stop();
      const outcome = { next, askIfSent: watch.formSeen && !watch.result };
      void (saving ?? Promise.resolve()).then(() => {
        resolve(outcome);
      });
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
