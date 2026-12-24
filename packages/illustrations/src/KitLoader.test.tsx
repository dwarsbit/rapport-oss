// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { KitLoader } from "./index";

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

describe("KitLoader", () => {
  it("draws the icon's four places, hidden from screen readers", () => {
    const loader = mount(<KitLoader />).querySelector<HTMLElement>(".sk-kit-loader")!;
    expect(loader.children).toHaveLength(4);
    expect(loader.getAttribute("aria-hidden")).toBe("true");
    expect(loader.getAttribute("role")).toBeNull();
    expect(loader.style.getPropertyValue("--sk-kit-size")).toBe("28px");
  });

  it("says what is loading when it stands alone", () => {
    const loader = mount(<KitLoader size={56} label="Loading" className="mx-auto" />)
      .firstElementChild as HTMLElement;
    expect(loader.getAttribute("role")).toBe("img");
    expect(loader.getAttribute("aria-label")).toBe("Loading");
    expect(loader.getAttribute("aria-hidden")).toBeNull();
    expect(loader.className).toBe("sk-kit-loader mx-auto");
    expect(loader.style.getPropertyValue("--sk-kit-size")).toBe("56px");
  });
});
