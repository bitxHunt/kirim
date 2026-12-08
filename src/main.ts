#!/usr/bin/env node
import * as p from "@clack/prompts";
import { BrowserSetupError } from "./browser/session.js";
import { runApp } from "./cli/app.js";
import { runInspect } from "./cli/inspect.js";
import { ProfileError } from "./config/profile.js";

const HELP = `apply-runner

Fills job application portals from your application queue, page by page.
It never presses Submit or moves to the next page: you do.

Usage:
  apply-runner                 pick a queued application and fill it
  apply-runner inspect [url]   save a portal page's form structure (for writing recipes)

Profile: ~/.config/apply-runner/profile.json (override with APPLY_RUNNER_PROFILE)
Example: profile.example.json in the project folder`;

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(HELP);
} else {
  try {
    const [command, arg] = process.argv.slice(2);
    if (command === "inspect") await runInspect(arg);
    else await runApp();
  } catch (error) {
    // Known problems get a plain message; anything else keeps its stack for debugging.
    if (error instanceof ProfileError || error instanceof BrowserSetupError) {
      p.log.error(error.message);
      p.outro("Stopped.");
    } else {
      console.error(error);
    }
    process.exitCode = 1;
  }
}
