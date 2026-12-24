// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipHost } from "./tooltip";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  page = document.createElement("div");
  const host = document.createElement("div");
  document.body.append(page, host);
  root = createRoot(host);
  act(() => root.render(<TooltipHost />));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const send = (target: Element, type: string, init: PointerEventInit = {}) =>
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerType: "mouse", ...init }),
    );
  });
const press = (target: Element, key: string) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
const wait = (ms = 1000) => act(() => vi.advanceTimersByTime(ms));
/** Lets the MutationObserver report. */
const settle = () => act(async () => Promise.resolve());
const bubble = () => document.querySelector("[role=tooltip]")?.textContent ?? null;

function add(html: string): HTMLElement {
  page.insertAdjacentHTML("beforeend", html);
  return page.lastElementChild as HTMLElement;
}

describe("TooltipHost", () => {
  it("shows a title after a moment, and keeps the browser's own tooltip away", () => {
    const button = add(`<button title="Bold (⌘B)"><svg></svg></button>`);
    send(button.firstElementChild!, "pointerover");
    expect(bubble()).toBeNull();
    expect(button.getAttribute("title")).toBe("");
    wait();
    expect(bubble()).toBe("Bold (⌘B)");
  });

  it("puts the title back when the pointer leaves", () => {
    const button = add(`<button title="Bold"></button>`);
    send(button, "pointerover");
    wait();
    send(page, "pointerover");
    expect(bubble()).toBeNull();
    expect(button.outerHTML).toBe(`<button title="Bold"></button>`);
  });

  it("shows the next one at once", () => {
    const first = add(`<button title="Bold"></button>`);
    const second = add(`<button title="Italic"></button>`);
    send(first, "pointerover");
    wait();
    send(second, "pointerover");
    wait(0);
    expect(bubble()).toBe("Italic");
  });

  it("keeps the name of an icon button, and describes one with text", () => {
    const icon = add(`<button title="Bold"><svg></svg></button>`);
    send(icon, "pointerover");
    expect(icon.getAttribute("aria-label")).toBe("Bold");
    const text = add(`<button title="Edits become suggestions">Suggest</button>`);
    send(text, "pointerover");
    wait();
    expect(icon.hasAttribute("aria-label")).toBe(false);
    expect(document.getElementById(text.getAttribute("aria-describedby")!)).toBe(
      document.querySelector("[role=tooltip]"),
    );
  });

  it("follows a title that changes under the pointer, and one that goes", async () => {
    const button = add(`<button title="Show preview"></button>`);
    send(button, "pointerover");
    wait();
    button.title = "Hide preview";
    await settle();
    expect(bubble()).toBe("Hide preview");
    expect(button.getAttribute("title")).toBe("");
    button.removeAttribute("title");
    await settle();
    expect(bubble()).toBeNull();
    send(page, "pointerover");
    expect(button.hasAttribute("title")).toBe(false);
  });

  it("shows the nearest title, and holds the ones around it", () => {
    const row = add(`<div title="main.tex"><button title="Stage"></button></div>`);
    send(row.firstElementChild!, "pointerover");
    wait();
    expect(bubble()).toBe("Stage");
    expect(row.getAttribute("title")).toBe("");
    send(row, "pointerover");
    wait();
    expect(bubble()).toBe("main.tex");
    expect(row.firstElementChild!.getAttribute("title")).toBe("Stage");
  });

  it("leaves the text of an editor alone, but not the buttons in it", () => {
    const text = add(
      `<div contenteditable="true"><a title="A site">link</a>` +
        `<button title="Change the level"></button>` +
        `<span contenteditable="false"><i title="Missing work">@key</i></span></div>`,
    );
    const [link, button, chip] = [...text.querySelectorAll("[title]")];
    send(link!, "pointerover");
    wait();
    expect(bubble()).toBeNull();
    expect(link!.getAttribute("title")).toBe("A site");
    send(button!, "pointerover");
    wait();
    expect(bubble()).toBe("Change the level");
    send(chip!, "pointerover");
    wait();
    expect(bubble()).toBe("Missing work");
  });

  it("shows what a part of a drawing says, in place of the title around it", () => {
    const box = add(
      `<div title="Map"><svg><g data-tooltip="Utrecht"><circle /></g></svg></div>`,
    );
    send(box.querySelector("circle")!, "pointerover");
    wait();
    expect(bubble()).toBe("Utrecht");
    expect(box.getAttribute("title")).toBe("");
  });

  it("closes on a press, a key and a scroll", () => {
    const button = add(`<button title="Bold"></button>`);
    for (const close of [
      () => send(button, "pointerdown"),
      () => press(button, "Escape"),
      () => act(() => void document.dispatchEvent(new Event("scroll"))),
    ]) {
      send(page, "pointerover");
      send(button, "pointerover");
      wait();
      expect(bubble()).toBe("Bold");
      close();
      wait();
      expect(bubble()).toBeNull();
    }
  });

  it("shows on Tab, and not when code moves the focus", () => {
    const button = add(`<button title="Bold"></button>`);
    act(() => button.focus());
    wait();
    expect(bubble()).toBeNull();
    act(() => button.blur());
    press(document.body, "Tab");
    act(() => button.focus());
    wait();
    expect(bubble()).toBe("Bold");
  });

  it("stays away for touch, frames and empty titles", () => {
    const button = add(`<button title="Bold"></button>`);
    send(button, "pointerover", { pointerType: "touch" });
    send(add(`<iframe title="Preview"></iframe>`), "pointerover");
    wait();
    expect(bubble()).toBeNull();
    send(add(`<button title=""></button>`), "pointerover");
    wait();
    expect(bubble()).toBeNull();
  });
});
