// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { startTheme } from "./theme";

let systemDark = false;
const listeners = new Set<() => void>();

beforeEach(() => {
  localStorage.clear();
  systemDark = false;
  listeners.clear();
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return systemDark;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
  }));
});

const setSystem = (dark: boolean) => {
  systemDark = dark;
  for (const listener of listeners) listener();
};

describe("startTheme", () => {
  it("follows the system until a choice is kept", () => {
    const root = document.createElement("div");
    const theme = startTheme("app.theme", root);
    expect(theme.get()).toBe("system");
    expect(root.classList.contains("dark")).toBe(false);
    setSystem(true);
    expect(root.classList.contains("dark")).toBe(true);
  });

  it("keeps a choice on this device and stops following the system", () => {
    const root = document.createElement("div");
    const theme = startTheme("app.theme", root);
    const changed = vi.fn();
    theme.subscribe(changed);
    theme.set("dark");
    expect(changed).toHaveBeenCalledOnce();
    expect(localStorage.getItem("app.theme")).toBe("dark");
    expect(root.classList.contains("dark")).toBe(true);
    setSystem(false);
    expect(root.classList.contains("dark")).toBe(true);

    const again = startTheme("app.theme", document.createElement("div"));
    expect(again.get()).toBe("dark");
    theme.set("system");
    expect(localStorage.getItem("app.theme")).toBeNull();
    expect(root.classList.contains("dark")).toBe(false);
  });

  it("ignores a kept value it doesn't know", () => {
    localStorage.setItem("app.theme", "sepia");
    expect(startTheme("app.theme", document.createElement("div")).get()).toBe("system");
  });
});
