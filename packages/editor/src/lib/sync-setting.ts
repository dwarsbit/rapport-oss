import { useCallback, useSyncExternalStore } from "react";

/**
 * Whether the desktop app syncs with the Scholarkit account: one switch for
 * every project of the app (Settings, Account), kept on this computer. It is
 * on unless turned off, so signing in brings the projects to the phone and
 * the browser. Off, the folders stay as they are and their links are kept:
 * turned on again, they pick up where they were.
 *
 * Used by the desktop apps of Waypoint, Cursive and Binder.
 */

const listeners = new Set<() => void>();
const keyOf = (app: string) => `${app}.sync`;

export function syncOn(app: string): boolean {
  try {
    return localStorage.getItem(keyOf(app)) !== "off";
  } catch {
    return true;
  }
}

export function setSyncOn(app: string, on: boolean) {
  try {
    if (on) localStorage.removeItem(keyOf(app));
    else localStorage.setItem(keyOf(app), "off");
  } catch {
    // Without storage the switch holds until the window closes.
    fallback.set(app, on);
  }
  listeners.forEach((listener) => listener());
}

const fallback = new Map<string, boolean>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key?.endsWith(".sync")) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The switch, kept up to date: `[on, set]`. */
export function useSyncSetting(app: string): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, () => fallback.get(app) ?? syncOn(app));
  const set = useCallback((next: boolean) => setSyncOn(app, next), [app]);
  return [on, set];
}
