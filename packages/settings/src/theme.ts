import { useSyncExternalStore } from "react";
import type { ThemeChoice } from "./controls";

/** Light, dark or the system's, kept on this device. */
export interface Theme {
  get(): ThemeChoice;
  set(choice: ThemeChoice): void;
  subscribe(listener: () => void): () => void;
}

const isChoice = (value: unknown): value is ThemeChoice =>
  value === "light" || value === "dark" || value === "system";

/**
 * Starts the theme for an app without one of its own: reads the choice kept under `key` in this
 * device's storage (System when there is none), puts `dark` on the root element, and follows the
 * system while the choice is System. Published pages and PDFs keep their own light colors.
 */
export function startTheme(
  key: string,
  root: HTMLElement = document.documentElement,
): Theme {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const listeners = new Set<() => void>();
  let choice: ThemeChoice = "system";
  try {
    const kept = localStorage.getItem(key);
    if (isChoice(kept)) choice = kept;
  } catch {
    // Storage is off: System.
  }
  const apply = () =>
    root.classList.toggle(
      "dark",
      choice === "dark" || (choice === "system" && media.matches),
    );
  apply();
  media.addEventListener("change", apply);
  return {
    get: () => choice,
    set(next) {
      if (next === choice) return;
      choice = next;
      try {
        if (next === "system") localStorage.removeItem(key);
        else localStorage.setItem(key, next);
      } catch {
        // Storage is full or off: the choice lasts until the app closes.
      }
      apply();
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The theme's current choice, for a settings row. */
export function useTheme(theme: Theme): ThemeChoice {
  return useSyncExternalStore(theme.subscribe, theme.get, theme.get);
}
