import { invoke } from "@tauri-apps/api/core";
import { t } from "@scholarkit/i18n";
import { isSafeHref } from "./safe-href";

/** Is this the desktop app, not the browser build? */
export const isDesktop =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** True on macOS. */
export const isMac =
  typeof navigator !== "undefined" &&
  /Mac/.test(navigator.platform || navigator.userAgent);

/**
 * A shortcut as the reader's keyboard shows it, from a spec like
 * "Mod+Shift+F": "⇧⌘F" on macOS (symbols in Apple's order) and
 * "Ctrl+Shift+F" elsewhere. "Mod" is Cmd on macOS and Ctrl elsewhere.
 */
export function shortcut(spec: string, mac: boolean = isMac): string {
  const parts = spec.split("+");
  const key = parts.pop() ?? "";
  const mods = new Set(parts.map((part) => part.toLowerCase()));
  if (mac) {
    return (
      (mods.has("alt") ? "⌥" : "") +
      (mods.has("shift") ? "⇧" : "") +
      (mods.has("mod") ? "⌘" : "") +
      key
    );
  }
  return [
    mods.has("mod") ? "Ctrl" : "",
    mods.has("alt") ? "Alt" : "",
    mods.has("shift") ? "Shift" : "",
    key,
  ]
    .filter(Boolean)
    .join("+");
}

/**
 * The macOS window has no title bar: its three window buttons sit over
 * the top left of the app, which keeps that corner free for them.
 */
export const hasWindowButtons = isMac && isDesktop;

/**
 * Drags the window by the part of the app that was pressed, as a title
 * bar would. Buttons, fields and links in it keep working.
 */
export function dragWindow(event: React.PointerEvent): void {
  if (!isDesktop || event.button !== 0) return;
  if ((event.target as HTMLElement).closest("button, input, a, [role='menu']")) return;
  void import("@tauri-apps/api/window")
    .then(({ getCurrentWindow }) => getCurrentWindow().startDragging())
    .catch(() => {});
}

/** "Today", "Yesterday", "Oct 28", or "Oct 28, 2025" in another year. */
export function formatOpened(time: number, now = new Date()): string {
  const date = new Date(time);
  const day = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86_400_000);
  if (days === 0) return t("Today");
  if (days === 1) return t("Yesterday");
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** Opens a web address in the browser: the system's, in the desktop app. */
export function openExternal(url: string): void {
  if (!isSafeHref(url)) return;
  if (!isDesktop) {
    window.open(url, "_blank", "noopener");
    return;
  }
  invoke("open_in_browser", { url }).catch(() => {});
}
