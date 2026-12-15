/**
 * Starting an app when some of its code files are gone. A page that was open before a deploy, or
 * that loaded during one, can ask for a file only the other version has. Each app's `main.tsx`
 * loads its screens with `import()` in one go, so several files fail at once.
 *
 * - The first missing file reloads the page once, to get the version now served. Every further
 *   missing file on that page is let go quietly: the page is already on its way out.
 * - Not again within 10 seconds, so a file that is really missing can't reload the page over and
 *   over. If the app still can't start then (offline, a file blocked), the page says so and offers
 *   Try again, instead of staying blank. That one is reported as an error.
 *
 * Vite tells about a missing file with the `vite:preloadError` event on `window`; when the event is
 * cancelled, the `import()` that failed gives `undefined` instead of throwing.
 */

import { t as activeT, type Translator } from "@scholarkit/i18n";

/** Where the time of the last reload is kept, for this tab. */
export const RELOAD_KEY = "reloaded-for-new-version";
/** The shortest time between two reloads for missing files. */
export const RELOAD_GAP_MS = 10_000;

export interface StartUpOptions {
  /** The app's name as people see it: "Cursive". */
  app: string;
  /** The page's own window unless a test gives another. */
  target?: Window;
  /** The tab's storage; null when the browser has it turned off. */
  storage?: () => Storage | null;
  reload?: () => void;
  now?: () => number;
  /** The translator; else the app's language (English when it didn't load). */
  t?: Translator["t"];
}

export interface StartUp {
  /**
   * The app's start failed: pass it to `start().catch(...)`. While the page reloads it does
   * nothing. When files were missing, it shows "<App> couldn't open" and rethrows, so the error
   * reports send it once; any other failure is rethrown as it was.
   */
  failed: (error: unknown) => void;
}

/** Watches for missing code files from now on. Call it before the app's first `import()`. */
export function guardStartUp({
  app,
  target = window,
  storage = () => {
    try {
      return target.sessionStorage;
    } catch {
      return null;
    }
  },
  reload = () => target.location.reload(),
  now = Date.now,
  t = activeT,
}: StartUpOptions): StartUp {
  let reloading = false;
  let missing = false;

  target.addEventListener("vite:preloadError", (event) => {
    missing = true;
    if (reloading || startReload()) event.preventDefault();
  });

  /** Reloads once, unless the last reload was less than 10 seconds ago. */
  function startReload(): boolean {
    try {
      const store = storage();
      if (!store) return false;
      const last = Number(store.getItem(RELOAD_KEY)) || 0;
      if (now() - last < RELOAD_GAP_MS) return false;
      store.setItem(RELOAD_KEY, String(now()));
    } catch {
      return false;
    }
    reloading = true;
    reload();
    return true;
  }

  return {
    failed(error) {
      if (reloading) return;
      if (!missing) throw error;
      showCouldntOpen({ app, target, reload, t });
      const failure = new Error("The app couldn't start: code files are missing", {
        cause: error,
      });
      failure.name = "StartFailed";
      throw failure;
    },
  };
}

/**
 * "<App> couldn't open" in place of the app, with Try again. Plain elements, with the app's
 * colors where its style sheet loaded: whatever failed to load, this still shows.
 */
export function showCouldntOpen({
  app,
  target = window,
  reload = () => target.location.reload(),
  t = activeT,
}: Pick<StartUpOptions, "app" | "target" | "reload" | "t">): HTMLElement {
  const document = target.document;
  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    style: string,
    text?: string,
  ) => {
    const element = document.createElement(tag);
    element.setAttribute("style", style);
    if (text) element.textContent = text;
    return element;
  };

  const screen = make(
    "main",
    "position:fixed;inset:0;display:flex;align-items:center;justify-content:center;" +
      "padding:24px;text-align:center;background:var(--background,#fff);" +
      "color:var(--foreground,#1c171d);font-family:var(--font-sans,system-ui,sans-serif)",
  );
  screen.className = "couldnt-open";
  const box = make(
    "div",
    "display:flex;flex-direction:column;align-items:center;max-width:340px",
  );
  const icon = make("img", "width:48px;height:48px;margin-bottom:20px");
  icon.setAttribute("src", new URL("favicon.svg", document.baseURI).href);
  icon.setAttribute("alt", "");
  const title = make(
    "h1",
    "margin:0 0 6px;font-size:15px;font-weight:600",
    t("{app} couldn’t open", { app }),
  );
  const text = make(
    "p",
    "margin:0 0 18px;font-size:13px;line-height:1.5;color:var(--muted-foreground,#7a6a7c)",
    t("Some of its files didn’t load. Check your internet connection and try again."),
  );
  const again = make(
    "button",
    "height:28px;padding:0 12px;border:0;border-radius:6px;cursor:pointer;font:inherit;" +
      "font-size:13px;font-weight:500;background:var(--primary,#1c171d);" +
      "color:var(--primary-foreground,#fff)",
    t("Try again"),
  );
  again.type = "button";
  again.addEventListener("click", () => reload());
  box.append(icon, title, text, again);
  screen.append(box);

  const root = document.getElementById("root");
  if (root) root.replaceChildren(screen);
  else document.body.append(screen);
  again.focus();
  return screen;
}
