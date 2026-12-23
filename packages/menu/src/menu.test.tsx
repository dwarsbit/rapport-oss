// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeContextMenu, ContextMenuHost, openContextMenu, openMenu } from "./host";
import type { MenuItem } from "./menu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<ContextMenuHost />));
});

afterEach(() => {
  act(() => closeContextMenu());
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

const contextmenu = (target: Element, init: MouseEventInit = {}) => {
  const event = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX: 40,
    clientY: 50,
    ...init,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

const items = () => [
  ...document.querySelectorAll<HTMLElement>(".sk-menu [role^=menuitem]"),
];
const labels = () => items().map((item) => item.textContent?.trim());
const key = (key: string) =>
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });

function row(entries: MenuItem[]) {
  const element = document.createElement("div");
  element.tabIndex = 0;
  element.textContent = "Row";
  element.addEventListener("contextmenu", (event) => openContextMenu(event, entries));
  document.body.append(element);
  return element;
}

describe("openContextMenu", () => {
  it("opens the items at the pointer and runs the one picked", () => {
    const rename = vi.fn();
    const target = row([
      { label: "Rename…", onSelect: rename },
      "separator",
      { label: "Delete…", destructive: true },
    ]);
    const event = contextmenu(target);
    expect(event.defaultPrevented).toBe(true);
    expect(labels()).toEqual(["Rename…", "Delete…"]);
    expect(document.querySelector<HTMLElement>(".sk-menu")?.style.left).toBe("40px");
    act(() => items()[0].click());
    expect(rename).toHaveBeenCalledOnce();
    expect(openMenu()).toBeNull();
  });

  it("leaves the browser's menu with Shift held", () => {
    const target = row([{ label: "Rename…" }]);
    const event = contextmenu(target, { shiftKey: true });
    expect(event.defaultPrevented).toBe(false);
    expect(items()).toHaveLength(0);
  });

  it("opens beside the row from the keyboard", () => {
    const target = row([{ label: "Rename…" }]);
    target.getBoundingClientRect = () => ({
      left: 100,
      top: 200,
      right: 300,
      bottom: 228,
      width: 200,
      height: 28,
      x: 100,
      y: 200,
      toJSON: () => ({}),
    });
    contextmenu(target, { clientX: 0, clientY: 0 });
    const menu = document.querySelector<HTMLElement>(".sk-menu");
    expect(menu?.style.left).toBe("124px");
    expect(menu?.style.top).toBe("228px");
  });

  it("moves with the arrow keys and opens a submenu with the right arrow", () => {
    const pick = vi.fn();
    const target = row([
      { label: "Open" },
      {
        label: "Status",
        items: [
          { label: "Inbox", checked: true },
          { label: "To read", checked: false, onSelect: pick },
        ],
      },
    ]);
    contextmenu(target);
    expect(document.activeElement?.textContent).toBe("Open");
    key("ArrowDown");
    expect(document.activeElement?.textContent?.trim()).toBe("Status");
    key("ArrowRight");
    expect(document.querySelectorAll(".sk-menu")).toHaveLength(2);
    expect(document.activeElement?.textContent?.trim()).toBe("Inbox");
    expect(document.activeElement?.getAttribute("aria-checked")).toBe("true");
    key("ArrowDown");
    key("ArrowLeft");
    expect(document.querySelectorAll(".sk-menu")).toHaveLength(1);
    key("ArrowRight");
    key("ArrowDown");
    act(() => (document.activeElement as HTMLElement).click());
    expect(pick).toHaveBeenCalledOnce();
  });

  it("jumps to an item by its first letter and closes with Escape", () => {
    const target = row([{ label: "Open" }, { label: "Rename…" }, { label: "Delete…" }]);
    contextmenu(target);
    key("d");
    expect(document.activeElement?.textContent).toBe("Delete…");
    key("Escape");
    expect(openMenu()).toBeNull();
  });

  it("skips disabled items", () => {
    const pick = vi.fn();
    const target = row([
      { label: "Set as main file", disabled: true, onSelect: pick },
      { label: "Rename…" },
    ]);
    contextmenu(target);
    expect(document.activeElement?.textContent).toBe("Rename…");
    act(() => items()[0].click());
    expect(pick).not.toHaveBeenCalled();
  });

  it("gives a field inside a row the text menu, not the row's", () => {
    const target = row([{ label: "Rename…" }]);
    const field = document.createElement("input");
    field.value = "Chapter one";
    target.append(field);
    contextmenu(field);
    expect(labels()).toEqual(
      ["Cut⌘X", "Copy⌘C", "Paste⌘V", "Select all⌘A"].map((l) =>
        l.replace(/⌘(.)$/, (_, k) =>
          /Mac/.test(navigator.platform || navigator.userAgent) ? `⌘${k}` : `Ctrl+${k}`,
        ),
      ),
    );
  });

  it("opens with a long-press on a touch screen", () => {
    vi.useFakeTimers();
    try {
      const target = row([{ label: "Rename…" }]);
      act(() => {
        target.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            pointerType: "touch",
            isPrimary: true,
            clientX: 30,
            clientY: 30,
          }),
        );
        vi.advanceTimersByTime(600);
      });
      expect(labels()).toEqual(["Rename…"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves the system's menu where no host draws ours, as in the phone apps", () => {
    act(() => root.render(null));
    const event = contextmenu(row([{ label: "Rename…" }]));
    expect(event.defaultPrevented).toBe(false);
    expect(openMenu()).toBeNull();
  });

  it("doesn't open for a short tap", () => {
    vi.useFakeTimers();
    try {
      const target = row([{ label: "Rename…" }]);
      act(() => {
        target.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            pointerType: "touch",
            isPrimary: true,
          }),
        );
        vi.advanceTimersByTime(200);
        target.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            pointerType: "touch",
            isPrimary: true,
          }),
        );
        vi.advanceTimersByTime(600);
      });
      expect(items()).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
