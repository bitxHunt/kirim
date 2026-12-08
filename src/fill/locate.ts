import type { Locator } from "playwright";

/**
 * A field is described by several candidate locators, most specific first,
 * because portals change their markup between versions and tenants.
 */
export type Candidates = readonly Locator[];

/** Returns the first candidate that is attached and visible right now. */
export async function firstVisible(candidates: Candidates): Promise<Locator | undefined> {
  for (const candidate of candidates) {
    const first = candidate.first();
    if (await first.isVisible().catch(() => false)) return first;
  }
  return undefined;
}

/** Like `firstVisible`, but waits up to `timeoutMs` for one to appear. */
export async function waitForAny(
  candidates: Candidates,
  timeoutMs: number,
  pollMs = 150,
): Promise<Locator | undefined> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = await firstVisible(candidates);
    if (found || Date.now() >= deadline) return found;
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/** Ids used inside CSS selectors must be plain, so they cannot inject selector syntax. */
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

export function idSelector(id: string): string {
  if (!SAFE_ID.test(id)) throw new Error(`Refusing unsafe element id: ${JSON.stringify(id)}`);
  return `[id="${id}"]`;
}
