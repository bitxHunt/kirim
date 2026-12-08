import { spawn } from "node:child_process";

/**
 * Opens a local file in the desktop's default app (a PDF viewer for PDFs).
 * Arguments go straight to the opener, never through a shell.
 */
export function openWithDefaultApp(path: string): void {
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  spawn(opener, [path], { detached: true, stdio: "ignore" })
    .on("error", () => undefined)
    .unref();
}
