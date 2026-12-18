#!/usr/bin/env node
import { readFileSync } from "node:fs";
import * as p from "@clack/prompts";
import { Command } from "commander";
import { BrowserSetupError } from "./browser/session.js";
import { type AddOptions, runAdd, runSheet } from "./cli/commands/add.js";
import { runApply } from "./cli/commands/apply.js";
import { runConfigEditor, runConfigPath, runConfigShow } from "./cli/commands/config.js";
import { runInspect } from "./cli/commands/inspect.js";
import { runList } from "./cli/commands/list.js";
import { type MarkOptions, runMark } from "./cli/commands/mark.js";
import { ProfileError } from "./config/profile.js";
import { SettingsError } from "./settings/settings.js";
import { STATES, StoreError } from "./store/applications.js";

const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };

/** Interactive commands need a real terminal for menus and key presses. */
function needsTerminal(): void {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new UsageError("This command is interactive: run it in a terminal.");
  }
}

class UsageError extends Error {
  override readonly name = "UsageError";
}

const program = new Command()
  .name("apply-runner")
  .description(
    "Fill job application portals from your application sheet, page by page.\n" +
      "It never presses Submit or moves to the next page: you do.",
  )
  .version(version, "-V, --version")
  .showSuggestionAfterError()
  .addHelpText(
    "after",
    `
Examples:
  apply-runner                    pick a queued application from a menu
  apply-runner apply acme         fill the application matching "acme"
  apply-runner list --portal talentconnect
  apply-runner sheet              open the application sheet
  apply-runner list --status applied
  apply-runner mark applied acme  record an application sent elsewhere
  apply-runner config             choose which optional fields to fill

Files:
  ~/.config/apply-runner/profile.json    who you are (see profile.example.json)
  ~/.config/apply-runner/settings.json   how to fill (apply-runner config)
  ~/.local/share/apply-runner/applications.csv   the application sheet`,
  );

program
  .command("apply", { isDefault: true })
  .description("fill a queued application (menu, or the one matching QUERY)")
  .argument("[query...]", "words to match against company, role or folder name")
  .option("-y, --yes", "open the browser without asking")
  .action(async (query: string[], options: { yes?: boolean }) => {
    needsTerminal();
    await runApply(query.length ? query.join(" ") : undefined, options);
  });

program
  .command("list")
  .alias("ls")
  .description("show the applications still to send")
  .option("-p, --portal <id>", "only this portal (workday, talentconnect)")
  .option("--status <status>", `${STATES.join(", ")} or all (default: open)`)
  .option("-s, --supported", "only applications on a supported portal")
  .option("--json", "print JSON for scripts")
  .action(runList);

program
  .command("add")
  .description("add a row to the application sheet")
  .requiredOption("-c, --company <name>", "company name")
  .requiredOption("-p, --position <title>", "job title")
  .option("-l, --link <url>", "page to apply on")
  .option("--payment <text>", 'for example "SGD 1,200 / month"')
  .option("--period <text>", 'for example "May to Aug 2027"')
  .option("--deadline <text>", "closing date")
  .action(async (options: AddOptions) => {
    await runAdd(options);
  });

program
  .command("sheet")
  .description("open the application sheet in the default spreadsheet app")
  .action(runSheet);

program
  .command("mark")
  .description("tick, reopen or skip an application by hand")
  .argument("<state>", STATES.join(", "))
  .argument("<query...>", "words to match against company, role or folder name")
  .option("--at <time>", "when it was sent, Singapore time (default: now)")
  .option("--reason <text>", "why it is skipped, for example closed")
  .action(async (state: string, query: string[], options: MarkOptions) => {
    await runMark(state, query, options);
  });

const config = program
  .command("config")
  .description("edit which optional fields are filled (interactive)")
  .action(async () => {
    needsTerminal();
    await runConfigEditor();
  });
config.command("show").description("print the current settings as JSON").action(runConfigShow);
config
  .command("path")
  .description("print where the settings, profile and data live")
  .action(runConfigPath);

program
  .command("inspect")
  .description("save a portal page's form structure, for writing recipes")
  .argument("[url]", "https link to open first")
  .action(async (url: string | undefined) => {
    needsTerminal();
    await runInspect(url);
  });

try {
  await program.parseAsync();
} catch (error) {
  // Known problems get a plain message; anything else keeps its stack for debugging.
  if (error instanceof UsageError) {
    console.error(`apply-runner: ${error.message}`);
    process.exitCode = 2;
  } else if (
    error instanceof ProfileError ||
    error instanceof SettingsError ||
    error instanceof StoreError ||
    error instanceof BrowserSetupError
  ) {
    p.log.error(error.message);
    process.exitCode = 1;
  } else {
    console.error(error);
    process.exitCode = 1;
  }
}
