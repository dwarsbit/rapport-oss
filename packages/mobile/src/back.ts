import { createContext, useContext, useEffect, useEffectEvent } from "react";
import { isPhone } from "./phone";

/**
 * How deep a screen is: 0 at the app's first screen, one more inside each stack of screens. Going
 * back asks the deepest first, so a page closes before the project it is in.
 */
export const BackLevel = createContext(0);

/** A sheet is over every screen: it closes before any of them goes back. */
const SHEET = 1000;

/**
 * What going back does right now. Android's Back button and gesture ask the deepest, and of
 * those the newest; with none, they leave the app, as the system does by itself.
 */
const handlers: Array<{ level: number; run: () => void }> = [];

/** The listener for Android's Back button while there is something to go back to. */
let listening: Promise<{ unregister(): Promise<void> }> | null = null;

/** Takes Android's Back button while a handler waits for it, and gives it back after. */
function listen() {
  if (!isPhone) return;
  if (handlers.length > 0 && !listening) {
    listening = import("@tauri-apps/api/app").then(({ onBackButtonPress }) =>
      onBackButtonPress(() => void goBack()),
    );
    // An iPhone has no such button, and an older app can't say: the system's own Back stays.
    listening.catch(() => {});
  } else if (handlers.length === 0 && listening) {
    const stop = listening;
    listening = null;
    void stop.then((listener) => listener.unregister()).catch(() => {});
  }
}

/**
 * Says what going back does from now on, until the function it returns is called. `level` is how
 * deep the screen is that asks (`BackLevel`).
 */
export function onBack(run: () => void, level = 0): () => void {
  const entry = { level, run };
  handlers.push(entry);
  listen();
  return () => {
    const at = handlers.indexOf(entry);
    if (at >= 0) handlers.splice(at, 1);
    // A sheet that closes as another opens keeps the listener: only an empty list gives it back.
    queueMicrotask(listen);
  };
}

/** Goes back one step: a sheet closes, or the deepest screen goes back. False with nothing to. */
export function goBack(): boolean {
  let first: (typeof handlers)[number] | undefined;
  for (const entry of handlers) if (!first || entry.level >= first.level) first = entry;
  if (!first) return false;
  first.run();
  return true;
}

/**
 * While `active`, going back (Android's Back button) calls `handler`, its latest version. A
 * sheet's comes before any screen's.
 */
export function useBack(active: boolean, handler: () => void, sheet = false): void {
  const depth = useContext(BackLevel);
  const level = sheet ? SHEET + depth : depth;
  const run = useEffectEvent(handler);
  useEffect(() => {
    if (!active) return;
    return onBack(() => run(), level);
  }, [active, level]);
}
