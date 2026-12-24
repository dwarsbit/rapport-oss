// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { goBack } from "./back";
import { Sheet } from "./Sheet";
import { Stack, type StackScreen } from "./Stack";
import { TabViews } from "./TabViews";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  act(() => vi.runAllTimers());
  vi.useRealTimers();
});

function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}

const screensOf = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLElement>(".phone-stack-screen")].map((screen) => ({
    key: screen.dataset.key,
    under: screen.hasAttribute("data-under"),
    entering: screen.hasAttribute("data-entering"),
    leaving: screen.hasAttribute("data-leaving"),
    inert: screen.inert,
    text: screen.textContent,
  }));

let clock = 0;
/** A touch on an element, as far as the stack and the sheet read one. */
function touch(target: Element, type: string, x: number, y: number) {
  const event = new Event(type, { bubbles: true }) as Event & {
    touches: Array<{ clientX: number; clientY: number }>;
    changedTouches: Array<{ clientX: number; clientY: number }>;
  };
  // A slow hand: each event comes a fifth of a second after the one before.
  clock += 200;
  Object.defineProperty(event, "timeStamp", { value: clock });
  const point = { clientX: x, clientY: y };
  event.touches = type === "touchend" ? [] : [point];
  event.changedTouches = [point];
  act(() => void target.dispatchEvent(event));
}

/** A list with pages that open over it, as the apps have them. */
function Pages({ onBack }: { onBack?: () => void }) {
  const [open, setOpen] = useState<string[]>([]);
  const screens: StackScreen[] = [
    {
      key: "list",
      node: (
        <button type="button" onClick={() => setOpen(["a"])}>
          List
        </button>
      ),
    },
    ...open.map((page) => ({
      key: `page:${page}`,
      node: (
        <button type="button" onClick={() => setOpen([...open, "b"])}>
          Page {page}
        </button>
      ),
    })),
  ];
  return (
    <Stack
      screens={screens}
      onBack={() => {
        onBack?.();
        setOpen(open.slice(0, -1));
      }}
    />
  );
}

describe("Stack", () => {
  it("slides a new screen in over the one that showed, which stays as it was", () => {
    const page = mount(<Pages />);
    expect(screensOf(page)).toMatchObject([
      { key: "list", under: false, inert: false },
    ]);
    const list = page.querySelector("button")!;

    act(() => list.click());
    expect(screensOf(page)).toMatchObject([
      { key: "list", under: true, inert: true },
      { key: "page:a", entering: true, inert: false },
    ]);
    // The same list, not a new one: what was scrolled or typed in it is still there.
    expect(page.querySelector("button")).toBe(list);

    act(() => vi.advanceTimersByTime(400));
    expect(screensOf(page)[1]).toMatchObject({ entering: false });
  });

  it("slides the screen out when going back, and then it is gone", () => {
    const page = mount(<Pages />);
    act(() => page.querySelector("button")!.click());
    act(() => vi.advanceTimersByTime(400));

    act(() => void goBack());
    expect(screensOf(page)).toMatchObject([
      { key: "list", under: false, inert: false },
      { key: "page:a", leaving: true, inert: true, text: "Page a" },
    ]);
    act(() => vi.advanceTimersByTime(400));
    expect(screensOf(page)).toMatchObject([{ key: "list" }]);
  });

  it("goes back one screen at a time, and not from the first", () => {
    const onBack = vi.fn();
    const page = mount(<Pages onBack={onBack} />);
    expect(goBack()).toBe(false);

    act(() => page.querySelector("button")!.click());
    act(() => page.querySelectorAll("button")[1]!.click());
    act(() => vi.advanceTimersByTime(400));
    expect(screensOf(page).map((screen) => screen.key)).toEqual([
      "list",
      "page:a",
      "page:b",
    ]);

    act(() => void goBack());
    act(() => vi.advanceTimersByTime(400));
    expect(screensOf(page).map((screen) => screen.key)).toEqual(["list", "page:a"]);
    act(() => void goBack());
    act(() => vi.advanceTimersByTime(400));
    expect(onBack).toHaveBeenCalledTimes(2);
    expect(goBack()).toBe(false);
  });

  it("goes back in the deepest stack first", () => {
    const outer = vi.fn();
    const inner = vi.fn();
    mount(
      <Stack
        onBack={outer}
        screens={[
          { key: "projects", node: "Projects" },
          {
            key: "project",
            node: (
              <Stack
                onBack={inner}
                screens={[
                  { key: "pages", node: "Pages" },
                  { key: "page", node: "Page" },
                ]}
              />
            ),
          },
        ]}
      />,
    );
    act(() => void goBack());
    expect(inner).toHaveBeenCalledOnce();
    expect(outer).not.toHaveBeenCalled();
  });

  it("goes back after a swipe from the left edge, and not after a short one", () => {
    const onBack = vi.fn();
    const page = mount(<Pages onBack={onBack} />);
    act(() => page.querySelector("button")!.click());
    act(() => vi.advanceTimersByTime(400));
    const stack = page.querySelector(".phone-stack")!;
    const top = () => page.querySelector<HTMLElement>('[data-key="page:a"]');

    touch(stack, "touchstart", 10, 300);
    touch(stack, "touchmove", 60, 302);
    expect(top()?.style.transform).toContain("translateX");
    touch(stack, "touchend", 60, 302);
    act(() => vi.advanceTimersByTime(800));
    expect(onBack).not.toHaveBeenCalled();
    expect(top()?.getAttribute("style")).toBeNull();

    touch(stack, "touchstart", 10, 300);
    touch(stack, "touchmove", 200, 305);
    touch(stack, "touchend", 200, 305);
    // It slides off first, then it is taken away.
    act(() => vi.advanceTimersByTime(300));
    act(() => vi.advanceTimersByTime(800));
    expect(onBack).toHaveBeenCalledOnce();
    expect(screensOf(page).map((screen) => screen.key)).toEqual(["list"]);
  });

  it("goes back in the deepest stack only, after a swipe", () => {
    const outer = vi.fn();
    const inner = vi.fn();
    const page = mount(
      <Stack
        onBack={outer}
        screens={[
          { key: "projects", node: "Projects" },
          {
            key: "project",
            node: (
              <Stack
                onBack={inner}
                screens={[
                  { key: "pages", node: "Pages" },
                  { key: "page", node: <p>Page</p> },
                ]}
              />
            ),
          },
        ]}
      />,
    );
    const text = page.querySelector("p")!;
    touch(text, "touchstart", 10, 300);
    touch(text, "touchmove", 200, 305);
    touch(text, "touchend", 200, 305);
    act(() => vi.advanceTimersByTime(300));
    act(() => vi.advanceTimersByTime(800));
    expect(inner).toHaveBeenCalledOnce();
    expect(outer).not.toHaveBeenCalled();
  });

  it("leaves a touch away from the edge, or one that scrolls, alone", () => {
    const onBack = vi.fn();
    const page = mount(<Pages onBack={onBack} />);
    act(() => page.querySelector("button")!.click());
    act(() => vi.advanceTimersByTime(400));
    const stack = page.querySelector(".phone-stack")!;

    touch(stack, "touchstart", 120, 300);
    touch(stack, "touchmove", 320, 300);
    touch(stack, "touchend", 320, 300);
    touch(stack, "touchstart", 10, 300);
    touch(stack, "touchmove", 14, 400);
    touch(stack, "touchmove", 200, 420);
    touch(stack, "touchend", 200, 420);
    act(() => vi.advanceTimersByTime(800));
    expect(onBack).not.toHaveBeenCalled();
  });
});

describe("TabViews", () => {
  it("keeps a tab's view as it was while another shows", () => {
    const views = {
      pages: () => <input aria-label="Search" />,
      recent: () => <p>Recent</p>,
    };
    const page = mount(<TabViews active="pages" views={views} />);
    expect(page.querySelectorAll(".phone-tabview")).toHaveLength(1);
    const field = page.querySelector("input")!;
    field.value = "kant";

    act(() => root?.render(<TabViews active="recent" views={views} />));
    const [first, second] = page.querySelectorAll<HTMLElement>(".phone-tabview");
    expect(first?.inert).toBe(true);
    expect(first?.hasAttribute("data-open")).toBe(false);
    expect(second?.hasAttribute("data-open")).toBe(true);

    act(() => root?.render(<TabViews active="pages" views={views} />));
    expect(page.querySelector("input")).toBe(field);
    expect(field.value).toBe("kant");
  });
});

describe("Sheet", () => {
  it("closes when going back, before the screen under it does", () => {
    const onClose = vi.fn();
    const onBack = vi.fn();
    mount(
      <Stack
        onBack={onBack}
        screens={[
          { key: "list", node: "List" },
          {
            key: "page",
            node: (
              <Sheet title="Quick note" onClose={onClose}>
                Note
              </Sheet>
            ),
          },
        ]}
      />,
    );
    act(() => void goBack());
    expect(onClose).toHaveBeenCalledOnce();
    expect(onBack).not.toHaveBeenCalled();
  });

  it("slides away as a picture once it is closed", () => {
    mount(
      <Sheet title="Quick note" onClose={() => {}}>
        <input aria-label="Title" defaultValue="Kant" />
      </Sheet>,
    );
    act(() => root?.render(null));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const ghost = document.querySelector<HTMLElement>(
      ".phone-sheet-layer[data-leaving]",
    );
    expect(ghost?.inert).toBe(true);
    expect(ghost?.getAttribute("aria-hidden")).toBe("true");
    expect(ghost?.textContent).toContain("Quick note");
    act(() => vi.advanceTimersByTime(300));
    expect(document.querySelector(".phone-sheet-layer")).toBeNull();
  });

  it("follows its handle down, and closes once it is let go far enough", () => {
    const onClose = vi.fn();
    const page = mount(
      <Sheet title="Quick note" onClose={onClose}>
        Note
      </Sheet>,
    );
    const handle = page.querySelector(".phone-grab")!;
    const sheet = page.querySelector<HTMLElement>(".phone-sheet")!;

    touch(handle, "touchstart", 180, 400);
    touch(handle, "touchmove", 180, 440);
    expect(sheet.style.transform).toBe("translateY(40px)");
    touch(handle, "touchend", 180, 440);
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet.style.transform).toBe("");

    touch(handle, "touchstart", 180, 400);
    touch(handle, "touchmove", 180, 520);
    touch(handle, "touchend", 180, 520);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
