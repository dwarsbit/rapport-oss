// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { guardStartUp, RELOAD_GAP_MS, RELOAD_KEY } from "./start-up";

/** A window of its own per test, so listeners don't pile up on the shared one. */
function setUp(lastReload?: number) {
  const target = new EventTarget() as unknown as Window;
  const store = new Map<string, string>();
  if (lastReload !== undefined) store.set(RELOAD_KEY, String(lastReload));
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  } as Storage;
  Object.assign(target, { document });
  const reload = vi.fn();
  const now = 1_000_000;
  const startUp = guardStartUp({
    app: "Cursive",
    target,
    storage: () => storage,
    reload,
    now: () => now,
  });
  /** What Vite does for a missing file: tells, then throws unless the event was cancelled. */
  const missingFile = (name: string) => {
    const error = new TypeError(`Failed to fetch dynamically imported module: ${name}`);
    const event = new Event("vite:preloadError", { cancelable: true });
    target.dispatchEvent(event);
    if (!event.defaultPrevented) throw error;
    return undefined;
  };
  return { startUp, reload, store, now, missingFile };
}

/** Runs a start that loads its files in one go, and what `failed` makes of its failure. */
function start(
  { startUp, missingFile }: ReturnType<typeof setUp>,
  files: string[],
): unknown {
  try {
    files.forEach((file) => missingFile(file));
    // Every import() gave undefined: the start fails on the first one it reads.
    throw new TypeError("Cannot destructure property 'App' of undefined");
  } catch (error) {
    try {
      startUp.failed(error);
      return null;
    } catch (thrown) {
      return thrown;
    }
  }
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("guardStartUp", () => {
  it("reloads once when files are missing, and lets the others go quietly", () => {
    const page = setUp();
    expect(start(page, ["App.js", "Desktop.js", "Web.js"])).toBeNull();
    expect(page.reload).toHaveBeenCalledTimes(1);
    expect(page.store.get(RELOAD_KEY)).toBe(String(page.now));
    expect(document.querySelector(".couldnt-open")).toBeNull();
  });

  it("says the app couldn't open when files are still missing right after a reload", () => {
    const page = setUp(1_000_000 - 2_000);
    const thrown = start(page, ["App.js", "Desktop.js"]);
    expect(page.reload).not.toHaveBeenCalled();
    expect(thrown).toMatchObject({ name: "StartFailed" });
    const screen = document.querySelector(".couldnt-open");
    expect(screen?.querySelector("h1")?.textContent).toBe("Cursive couldn’t open");
    expect(screen?.querySelector("p")?.textContent).toBe(
      "Some of its files didn’t load. Check your internet connection and try again.",
    );
    const again = screen?.querySelector("button");
    expect(again?.textContent).toBe("Try again");
    again?.click();
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("reloads again once the last reload is 10 seconds old", () => {
    const page = setUp(1_000_000 - RELOAD_GAP_MS);
    expect(start(page, ["App.js"])).toBeNull();
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("doesn't reload when the tab's storage is off, and says so instead", () => {
    const target = new EventTarget() as unknown as Window;
    Object.assign(target, { document });
    const reload = vi.fn();
    const startUp = guardStartUp({
      app: "Waypoint",
      target,
      storage: () => null,
      reload,
    });
    const event = new Event("vite:preloadError", { cancelable: true });
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(() => startUp.failed(new TypeError("Failed to fetch"))).toThrow(
      "couldn't start",
    );
    expect(reload).not.toHaveBeenCalled();
    expect(document.querySelector(".couldnt-open h1")?.textContent).toBe(
      "Waypoint couldn’t open",
    );
  });

  it("rethrows any other failure as it was", () => {
    const page = setUp();
    const error = new Error("Something else");
    expect(() => page.startUp.failed(error)).toThrow(error);
    expect(document.querySelector(".couldnt-open")).toBeNull();
  });
});
