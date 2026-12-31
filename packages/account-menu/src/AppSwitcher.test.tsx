// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startFeatures } from "@scholarkit/features";
import { AppSwitcher, type AppSwitcherProps } from "./AppSwitcher";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

async function render(props: Partial<AppSwitcherProps> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <AppSwitcher app="binder" {...props}>
        {"children" in props ? props.children : <span>icon</span>}
      </AppSwitcher>,
    ),
  );
}

const trigger = () => host!.querySelector<HTMLButtonElement>("button")!;
const menu = () => host!.querySelector('[role="menu"]');
const items = () => [...host!.querySelectorAll<HTMLElement>('[role="menuitem"]')];
const item = (name: string) => items().find((i) => i.textContent?.startsWith(name))!;
const open = () => act(async () => trigger().click());
const press = (key: string) =>
  act(async () => {
    const from = host!.contains(document.activeElement)
      ? document.activeElement!
      : trigger();
    from.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });

describe("AppSwitcher in the browser", () => {
  it("lists the dashboard, all the apps and the website as links", async () => {
    await render();
    expect(menu()).toBeNull();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    await open();
    expect(items().map((i) => i.getAttribute("href"))).toEqual([
      "/",
      "/binder/projects",
      "/cursive/projects",
      "/polemic/projects",
      "/waypoint/projects",
      "/primer/",
      "/courses",
      "/figure/",
      "/chart/",
      "/rapport/",
      "/formula/",
      "/logic/",
      "/automata/",
      "/molecule/",
      "https://scholarkit.app/",
      "https://scholarkit.app/docs/",
    ]);
    expect(
      items()
        .map((i) => i.getAttribute("target"))
        .filter(Boolean),
    ).toHaveLength(2);
    expect(item("Cursive").textContent).toContain("Notes, slides and tutorials");
  });

  it("leaves out new apps that are hidden from this person", async () => {
    const apps = () => items().map((i) => i.getAttribute("href")!);
    await startFeatures({ ask: () => Promise.resolve({ shown: ["chart"] }) });
    try {
      await render({ app: "formula" });
      await open();
      expect(apps()).toContain("/chart/");
      expect(apps()).not.toContain("/formula/");
      expect(apps()).not.toContain("/molecule/");
    } finally {
      await startFeatures({ ask: () => Promise.reject(new Error("none")), dev: true });
    }
  });

  it("puts the smaller apps in a column of their own", async () => {
    await render();
    await open();
    const columns = [...host!.querySelectorAll(".app-switcher-group")].map((column) =>
      [...column.querySelectorAll(".app-switcher-name")].map(
        (name) => name.textContent,
      ),
    );
    expect(columns).toEqual([
      ["Binder", "Cursive", "Polemic", "Waypoint", "Primer", "Courses"],
      ["Figure", "Chart", "Rapport", "Formula", "Logic", "Automata", "Molecule"],
    ]);
  });

  it("moves between the columns with the left and right arrow keys", async () => {
    await render();
    await open();
    item("Cursive").focus();
    await press("ArrowLeft");
    expect(document.activeElement).toBe(item("Cursive"));
    await press("ArrowRight");
    expect(document.activeElement).toBe(item("Chart"));
    await press("ArrowLeft");
    expect(document.activeElement).toBe(item("Cursive"));
    // The column at the left is shorter.
    item("Molecule").focus();
    await press("ArrowLeft");
    expect(document.activeElement).toBe(item("Courses"));
  });

  it("checks the open app", async () => {
    await render({ app: "cursive" });
    await open();
    expect(items().filter((i) => i.hasAttribute("aria-current"))).toEqual([
      item("Cursive"),
    ]);
  });

  it("checks a small app when that is open", async () => {
    await render({ app: "logic", place: "header" });
    await open();
    expect(items().filter((i) => i.hasAttribute("aria-current"))).toEqual([
      item("Logic"),
    ]);
  });

  it("moves with the arrow keys and closes with Escape", async () => {
    await render();
    trigger().focus();
    await open();
    await press("ArrowDown");
    expect(document.activeElement).toBe(items()[0]);
    await press("ArrowUp");
    expect(document.activeElement).toBe(items().at(-1));
    await press("ArrowDown");
    expect(document.activeElement).toBe(items()[0]);
    await press("Escape");
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("starts from the bottom with the up arrow", async () => {
    await render();
    trigger().focus();
    await open();
    await press("ArrowUp");
    expect(document.activeElement).toBe(items().at(-1));
  });

  it("closes on a press outside it", async () => {
    await render();
    await open();
    await act(async () => {
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    expect(menu()).toBeNull();
  });
});

describe("AppSwitcher on the dashboard", () => {
  it("shows Scholarkit's icon and checks the dashboard", async () => {
    await render({ app: undefined, children: undefined, place: "header" });
    expect(trigger().querySelector("svg[data-kit]")).not.toBeNull();
    await open();
    expect(items().filter((i) => i.hasAttribute("aria-current"))).toEqual([
      item("Dashboard"),
    ]);
  });

  it("goes by the features and the language the page gives", async () => {
    await render({
      app: undefined,
      shown: ["chart"],
      translator: { t: (message: string) => message.toUpperCase() },
    });
    await open();
    const links = items().map((i) => i.getAttribute("href"));
    expect(links).toContain("/logic/");
    expect(links).toContain("/chart/");
    expect(links).not.toContain("/formula/");
    expect(links).not.toContain("/molecule/");
    expect(trigger().getAttribute("aria-label")).toBe("SCHOLARKIT APPS");
    expect(item("Logic").textContent).toContain("WRITE PROOFS AND TRUTH TABLES");
  });
});

describe("AppSwitcher in a desktop app", () => {
  it("starts with the app's own list and opens the others in the browser", async () => {
    const openPage = vi.fn();
    const onSelect = vi.fn();
    await render({ openPage, list: { label: "All binders", onSelect } });
    await open();
    expect(items()).toHaveLength(16);
    expect(host!.querySelector("a")).toBeNull();
    expect(menu()!.textContent).not.toContain("Dashboard");
    await act(async () => item("All binders").click());
    expect(onSelect).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();

    await open();
    await act(async () => item("Primer").click());
    expect(openPage).toHaveBeenCalledExactlyOnceWith("/primer/");

    await open();
    await act(async () => item("Documentation").click());
    expect(openPage).toHaveBeenLastCalledWith("https://scholarkit.app/docs/");
  });

  it("only closes on the app that is open", async () => {
    const openPage = vi.fn();
    await render({ openPage });
    await open();
    expect(items()).toHaveLength(15);
    await act(async () => item("Binder").click());
    expect(openPage).not.toHaveBeenCalled();
    expect(menu()).toBeNull();
  });
});
