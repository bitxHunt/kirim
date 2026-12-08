import { basename, join } from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import type { BrowserContext } from "playwright";
import { openBrowser } from "../../browser/session.js";
import { saveSnapshot } from "../../inspect/store.js";
import { type ApplicationPlan, buildPlan } from "../../plan/plan.js";
import type { Step } from "../../recipes/types.js";
import { Assistant } from "../../runner/assistant.js";
import { listenForKeys } from "../keys.js";
import { openWithDefaultApp } from "../open-file.js";
import {
  KEY_HELP,
  entryHint,
  entryLabel,
  fieldsTable,
  planSummary,
  reportSummary,
} from "../render.js";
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

/** `apply-runner [apply] [query]`: pick (or match) a queued job and fill it. */
export async function runApply(query: string | undefined, options: ApplyOptions): Promise<void> {
  p.intro(pc.bgMagenta(pc.black(" apply-runner ")));
  const loaded = await loadAll();
  loaded.warnings.forEach((w) => {
    p.log.warn(w);
  });

  const chosen = await choose(loaded, query);
  if (!chosen) return;

  const plan = await buildPlan(chosen.recipe.id, loaded.settings, chosen.entry);
  p.note(planSummary(plan), `${entryLabel(chosen.entry)} · ${chosen.recipe.name}`);
  if (!options.yes) {
    const go = await p.confirm({ message: "Open it in the browser?" });
    if (p.isCancel(go) || !go) {
      p.outro("Nothing opened.");
      return;
    }
  }

  const spin = p.spinner();
  spin.start("Opening the browser");
  const browser = await openBrowser(loaded.paths.browserDir);
  const page = browser.pages()[0] ?? (await browser.newPage());
  await page.goto(chosen.url.href, { waitUntil: "domcontentloaded" });
  spin.stop("Browser open");

  await assist(browser, chosen, loaded, plan);
  p.outro(`If you submitted it, run ${pc.cyan("/apply sync")} in Claude Code to file it.`);
}

async function choose(loaded: Loaded, query: string | undefined): Promise<Runnable | undefined> {
  const { entries, runnable } = await readRunnable(loaded.profile.queueDir);
  const candidates = query ? matchQuery(runnable, query) : runnable;
  p.log.info(
    `${entries.length} queued · ${runnable.length} on a supported portal` +
      (query ? ` · ${candidates.length} match "${query}"` : ""),
  );
  if (candidates.length === 0) {
    p.outro(
      query
        ? `No supported application matches "${query}". Try: apply-runner list`
        : "Nothing to fill.",
    );
    process.exitCode = query ? 1 : 0;
    return undefined;
  }
  if (candidates.length === 1) return candidates[0];

  const choice = await p.select({
    message: "Which application?",
    options: candidates.map((r) => ({
      value: r,
      label: entryLabel(r.entry),
      hint: entryHint(r.entry, r.recipe.name),
    })),
  });
  if (p.isCancel(choice)) {
    p.outro("Cancelled.");
    return undefined;
  }
  return choice;
}

/** Fills pages as the user moves through them, until they quit or close the browser. */
async function assist(
  browser: BrowserContext,
  { entry, recipe }: Runnable,
  { profile, paths }: Loaded,
  plan: ApplicationPlan,
): Promise<void> {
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

  await new Promise<void>((resolve) => {
    const finish = () => {
      assistant.stop();
      stopKeys();
      resolve();
    };
    const stopKeys = listenForKeys({
      quit: () => void browser.close(),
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
    browser.on("close", finish);
    assistant.start();
  });
}
