// @vitest-environment happy-dom
import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAnchoredMenu } from "./anchored";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Menu({ align }: { align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menu = useAnchoredMenu({
    open,
    anchor: box,
    onClose: () => setOpen(false),
    align,
  });
  return (
    <div ref={box} data-box>
      <button aria-haspopup="menu" onClick={() => setOpen(!open)}>
        More
      </button>
      {open && (
        <div ref={menu} role="menu">
          <button role="menuitem">One</button>
        </div>
      )}
    </div>
  );
}

let root: Root;
let host: HTMLElement;
const showPopover = vi.fn();

/** The button's place in a window of 1000 by 700, and a menu of 200 by 300. */
function layout(at: { top: number; left: number }) {
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1000);
  vi.stubGlobal("innerHeight", 700);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(at.left, at.top, 120, 30),
  );
}

beforeEach(() => {
  Object.assign(HTMLElement.prototype, { showPopover });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  showPopover.mockClear();
  delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
});

const menu = () => host.querySelector<HTMLElement>("[role=menu]");
const trigger = () => host.querySelector<HTMLElement>("[aria-haspopup]")!;
const show = (align?: "start" | "end") => {
  act(() => root.render(<Menu align={align} />));
  act(() => trigger().click());
};

describe("useAnchoredMenu", () => {
  it("opens in the top layer, under the button", () => {
    layout({ top: 100, left: 50 });
    show();
    expect(showPopover).toHaveBeenCalledOnce();
    expect(menu()!.getAttribute("popover")).toBe("manual");
    expect(menu()!.style.top).toBe("134px");
    expect(menu()!.style.left).toBe("50px");
  });

  it("opens above the button when there is more room, lined up with its end", () => {
    layout({ top: 600, left: 500 });
    show("end");
    expect(menu()!.style.top).toBe("296px");
    expect(menu()!.style.left).toBe("420px");
  });

  it("stays in the window, and scrolls when it is too tall", () => {
    layout({ top: 200, left: 950 });
    vi.stubGlobal("innerHeight", 400);
    show();
    expect(menu()!.style.top).toBe("8px");
    expect(menu()!.style.maxHeight).toBe("188px");
    expect(menu()!.style.left).toBe("792px");
  });

  it("closes on a click elsewhere, not on one inside", () => {
    layout({ top: 100, left: 50 });
    show();
    const down = (target: Element) =>
      act(() => {
        target.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      });
    down(menu()!.firstElementChild!);
    expect(menu()).not.toBeNull();
    down(document.body);
    expect(menu()).toBeNull();
  });

  it("closes on Escape before the dialog around it, and gives the button the focus", () => {
    layout({ top: 100, left: 50 });
    show();
    const dialog = vi.fn();
    document.addEventListener("keydown", dialog, true);
    const event = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      menu()!.dispatchEvent(event);
    });
    document.removeEventListener("keydown", dialog, true);
    expect(menu()).toBeNull();
    expect(event.defaultPrevented).toBe(true);
    expect(dialog).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger());
  });

  it("stays where the CSS puts it in a browser without the Popover API", () => {
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
    show();
    expect(menu()!.hasAttribute("popover")).toBe(false);
    expect(menu()!.style.position).toBe("");
  });
});
