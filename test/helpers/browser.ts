import { readFile } from "node:fs/promises";
import { type Browser, type Page, chromium } from "playwright";
import { afterAll, beforeAll } from "vitest";

/** Shares one headless browser per test file; each test gets a fresh page. */
export function useBrowser(): { page: (html: string) => Promise<Page> } {
  let browser: Browser;
  beforeAll(async () => {
    browser = await chromium.launch();
  });
  afterAll(async () => {
    await browser.close();
  });
  return {
    page: async (html) => {
      const page = await browser.newPage();
      await page.setContent(html);
      return page;
    },
  };
}

export function fixture(name: string): Promise<string> {
  return readFile(new URL(`../fixtures/${name}`, import.meta.url), "utf8");
}
