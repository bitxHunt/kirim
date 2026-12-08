import * as p from "@clack/prompts";
import pc from "picocolors";
import type { BrowserContext } from "playwright";
import { openBrowser } from "../browser/session.js";
import { appPaths } from "../config/paths.js";
import { type Profile, loadProfile } from "../config/profile.js";
import { type QueueEntry, readQueue } from "../queue/queue.js";
import { recipeFor } from "../recipes/registry.js";
import type { Recipe, Step } from "../recipes/types.js";
import { Assistant } from "../runner/assistant.js";
import { listenForKeys } from "./keys.js";
import {
  KEY_HELP,
  documentsSummary,
  entryHint,
  entryLabel,
  fieldsTable,
  reportSummary,
} from "./render.js";

interface Runnable {
  readonly entry: QueueEntry;
  readonly recipe: Recipe;
  readonly url: URL;
}

const STEP_ICON: Record<Step["kind"], string> = {
  fill: pc.magenta("◆"),
  start: pc.magenta("◆"),
  wait: pc.yellow("◇"),
  manual: pc.yellow("◇"),
  review: pc.green("◆"),
};

export async function runApp(): Promise<void> {
  p.intro(pc.bgMagenta(pc.black(" apply-runner ")));

  const paths = appPaths();
  const { profile, permissionWarning } = await loadProfile(paths.profileFile);
  if (permissionWarning) p.log.warn(permissionWarning);

  const runnable = await pickApplication(profile.queueDir);
  if (!runnable) return;

  p.note(documentsSummary(runnable.entry), "Documents");
  const go = await p.confirm({ message: `Open the ${runnable.recipe.name} page in the browser?` });
  if (p.isCancel(go) || !go) {
    p.outro("Nothing opened.");
    return;
  }

  const spin = p.spinner();
  spin.start("Opening the browser");
  const browser = await openBrowser(paths.browserDir);
  const page = browser.pages()[0] ?? (await browser.newPage());
  await page.goto(runnable.url.href, { waitUntil: "domcontentloaded" });
  spin.stop("Browser open");

  await assist(browser, runnable, profile);
  p.outro(
    `If you submitted it, run ${pc.cyan("/apply sync")} in Claude Code to file it in the tracker.`,
  );
}

async function pickApplication(queueDir: string): Promise<Runnable | undefined> {
  const spin = p.spinner();
  spin.start("Reading the queue");
  const entries = await readQueue(queueDir);
  const runnable = entries.flatMap((entry): Runnable[] => {
    const url = entry.apply?.url;
    const recipe = recipeFor(url);
    return recipe && url ? [{ entry, recipe, url }] : [];
  });
  spin.stop(`${entries.length} queued · ${pc.bold(String(runnable.length))} on a supported portal`);

  if (!runnable.length) {
    p.outro("Nothing to fill: no queued application links to a supported portal yet.");
    return undefined;
  }
  const choice = await p.select({
    message: "Which application?",
    options: runnable.map((r) => ({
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
  profile: Profile,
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
    { profile, entry },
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

  await new Promise<void>((resolve) => {
    const finish = () => {
      assistant.stop();
      stopKeys();
      resolve();
    };
    const stopKeys = listenForKeys({
      quit: () => void browser.close(),
      f: () => void assistant.refill(),
      d: () =>
        void assistant.describeFields().then((fields) => {
          p.note(fieldsTable(fields), "Fields on this page");
        }),
    });
    browser.on("close", finish);
    assistant.start();
  });
}
