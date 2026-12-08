// Runs snapshotPage through tsx, the way `pnpm start` does, and prints the result.
import { chromium } from "playwright";
import { snapshotPage } from "../../src/inspect/snapshot.js";

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<label for="a">Name</label><input id="a" /><button>Go</button>');
console.log(JSON.stringify(await snapshotPage(page)));
await browser.close();
