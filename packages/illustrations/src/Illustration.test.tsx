// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ILLUSTRATION_NAMES, Illustration } from "./index";
import { DARK, LIGHT, illustrationSvg } from "./svg";
import { DRAWINGS, type Shape } from "./drawings";

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function mount(node: ReactNode): HTMLElement {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  act(() => root!.render(node));
  return el;
}

const flat = (shapes: Shape[]): Shape[] =>
  shapes.flatMap((s) => (s.el === "g" ? flat(s.c) : [s]));

describe("Illustration", () => {
  it("draws every illustration, hidden from screen readers", () => {
    for (const name of ILLUSTRATION_NAMES) {
      const svg = mount(<Illustration name={name} />).querySelector("svg")!;
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("width")).toBe("160");
      expect(svg.getAttribute("height")).toBe("120");
      expect(svg.querySelectorAll("path,rect,circle").length).toBeGreaterThan(1);
      act(() => root?.unmount());
      root = null;
    }
  });

  it("has exactly one Kit shape as its color", () => {
    for (const name of ILLUSTRATION_NAMES) {
      const tints = flat(DRAWINGS[name]).filter((s) => s.el !== "g" && s.k === "tint");
      expect(tints, name).toHaveLength(1);
    }
  });

  it("uses the app's own colors unless told otherwise", () => {
    const svg = mount(<Illustration name="mug" tint="#0F5B62" />).querySelector("svg")!;
    expect(svg.style.getPropertyValue("--sk-ill-tint")).toBe("#0F5B62");
    expect(svg.style.getPropertyValue("--sk-ill-line")).toBe(
      "var(--foreground, #090b0c)",
    );
  });
});

describe("illustrationSvg", () => {
  it("writes fixed colors for light and dark", () => {
    const light = illustrationSvg("envelope", { ...LIGHT, tint: "#B5841C" });
    const dark = illustrationSvg("envelope", { ...DARK, tint: "#E7BD63" });
    expect(light).toContain('fill="#B5841C"');
    expect(light).toContain('stroke="#090B0C"');
    expect(dark).toContain('stroke="#F1F3F3"');
    expect(light).not.toContain("var(");
  });
});
