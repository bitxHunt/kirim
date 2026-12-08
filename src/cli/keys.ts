import { emitKeypressEvents } from "node:readline";

type Handlers = Partial<Record<string, () => void>> & { quit: () => void };

/**
 * Listens for single key presses. Returns a function that restores the
 * terminal. Ctrl+C always quits.
 */
export function listenForKeys(handlers: Handlers): () => void {
  const { stdin } = process;
  if (!stdin.isTTY) return () => undefined;
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.resume();
  const onKey = (_: string, key: { name?: string; ctrl?: boolean } | undefined) => {
    if (!key?.name) return;
    if (key.ctrl && key.name === "c") handlers.quit();
    else if (key.name === "q" || key.name === "escape") handlers.quit();
    else handlers[key.name]?.();
  };
  stdin.on("keypress", onKey);
  return () => {
    stdin.off("keypress", onKey);
    stdin.setRawMode(false);
    stdin.pause();
  };
}
