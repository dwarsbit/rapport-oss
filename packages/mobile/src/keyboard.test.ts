// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showTyping, watchKeyboard } from "./keyboard";

const root = document.documentElement;
let stop = () => {};

function resize(height: number, width = 390) {
  Object.assign(window, { innerHeight: height, innerWidth: width });
  window.dispatchEvent(new Event("resize"));
}

function boxed(element: Element, top: number, height: number) {
  element.getBoundingClientRect = () => new DOMRect(0, top, 390, height);
}

beforeEach(() => {
  Object.assign(window, { innerHeight: 800, innerWidth: 390 });
});
afterEach(() => {
  stop();
  stop = () => {};
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("watchKeyboard", () => {
  it("marks the phone, and the keyboard while it makes the page shorter", () => {
    stop = watchKeyboard();
    expect(root.hasAttribute("data-phone")).toBe(true);
    expect(root.hasAttribute("data-keyboard")).toBe(false);
    resize(470);
    expect(root.hasAttribute("data-keyboard")).toBe(true);
    resize(800);
    expect(root.hasAttribute("data-keyboard")).toBe(false);
  });

  it("takes no small change or turned phone for a keyboard", () => {
    stop = watchKeyboard();
    resize(740);
    expect(root.hasAttribute("data-keyboard")).toBe(false);
    resize(390, 800);
    expect(root.hasAttribute("data-keyboard")).toBe(false);
  });

  it("scrolls to the text once WebKit has put the page back", () => {
    document.body.innerHTML = `<div id="scroll" style="overflow-y: auto"><input></div>`;
    const scroller = document.getElementById("scroll")!;
    const field = document.querySelector("input")!;
    Object.defineProperties(scroller, {
      scrollHeight: { value: 2000 },
      clientHeight: { value: 370 },
    });
    boxed(scroller, 100, 370);
    boxed(field, 500, 40);
    field.focus();
    stop = watchKeyboard();
    resize(470);
    const scrolled = vi.spyOn(window, "scrollY", "get").mockReturnValue(88);
    window.dispatchEvent(new Event("scroll"));
    expect(scroller.scrollTop).toBe(0);
    scrolled.mockReturnValue(0);
    window.dispatchEvent(new Event("scroll"));
    // From 540 to 12 px above the end of the page at 470.
    expect(scroller.scrollTop).toBe(82);
  });

  it("leaves nothing behind when it stops", () => {
    watchKeyboard()();
    resize(470);
    expect(root.hasAttribute("data-phone")).toBe(false);
    expect(root.hasAttribute("data-keyboard")).toBe(false);
  });
});

describe("showTyping", () => {
  function page(fieldTop: number, fieldHeight = 40) {
    document.body.innerHTML = `<div id="scroll" style="overflow-y: auto"><input></div><div class="phone-keybar"></div>`;
    window.innerHeight = 470;
    const scroller = document.getElementById("scroll")!;
    const field = document.querySelector("input")!;
    boxed(scroller, 100, 370);
    boxed(field, fieldTop, fieldHeight);
    boxed(document.querySelector(".phone-keybar")!, 422, 48);
    Object.defineProperties(scroller, {
      scrollHeight: { value: 2000 },
      clientHeight: { value: 370 },
    });
    scroller.scrollTop = 200;
    field.focus();
    return scroller;
  }

  it("scrolls a field under the keyboard to just above the bar", () => {
    const scroller = page(500);
    showTyping();
    // From 540 to 12 px above the bar at 422.
    expect(scroller.scrollTop).toBe(200 + 130);
  });

  it("leaves a field that shows where it is", () => {
    const scroller = page(200);
    showTyping();
    expect(scroller.scrollTop).toBe(200);
  });

  it("shows a field taller than the space from its top", () => {
    const scroller = page(300, 900);
    showTyping();
    expect(scroller.scrollTop).toBe(200 + 188);
  });
});
