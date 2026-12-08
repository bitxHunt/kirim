import { chmod, mkdir } from "node:fs/promises";
import { type BrowserContext, chromium } from "playwright";

export class BrowserSetupError extends Error {
  override readonly name = "BrowserSetupError";
}

/**
 * Opens a visible browser with its own persistent profile, so portal sign-ins
 * survive between runs. The profile folder holds session cookies, so only the
 * owner may read it.
 */
export async function openBrowser(profileDir: string): Promise<BrowserContext> {
  await mkdir(profileDir, { recursive: true, mode: 0o700 });
  await chmod(profileDir, 0o700);
  try {
    return await chromium.launchPersistentContext(profileDir, {
      headless: false,
      viewport: null,
      acceptDownloads: false,
      args: ["--start-maximized"],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/Executable doesn't exist|browserType\.launch/i.test(message)) {
      throw new BrowserSetupError(
        "Playwright's Chromium is not installed. Run: pnpm exec playwright install chromium",
      );
    }
    if (/ProcessSingleton|profile.*in use|SingletonLock/i.test(message)) {
      throw new BrowserSetupError("The runner's browser is already open. Close it and try again.");
    }
    throw error;
  }
}
