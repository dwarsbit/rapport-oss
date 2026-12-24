// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PullToRefresh } from "./PullToRefresh";
import { markScrolled, watchScrolled } from "./scrolled";
import { PhoneSkeleton } from "./Skeleton";
import { TabViews } from "./TabViews";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.useRealTimers();
});

function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}

/** A touch on an element, as far as the list reads one. */
function touch(target: Element, type: string, y: number) {
  const event = new Event(type, { bubbles: true }) as Event & {
    touches: Array<{ clientX: number; clientY: number }>;
    changedTouches: Array<{ clientX: number; clientY: number }>;
  };
  const point = { clientX: 100, clientY: y };
  event.touches = type === "touchend" ? [] : [point];
  event.changedTouches = [point];
  act(() => void target.dispatchEvent(event));
}

describe("a screen that is still opening", () => {
  it("shows its name and title, grey rows, and says what happens", () => {
    const page = mount(
      <PhoneSkeleton
        icon="i"
        place="Thesis"
        title="Pages"
        status="Opening Thesis…"
        rows={4}
        foot={<nav>Tabs</nav>}
      >
        <button type="button">Your projects</button>
      </PhoneSkeleton>,
    );
    expect(page.querySelector(".phone-place-name")?.textContent).toBe("Thesis");
    expect(page.querySelector("h1")?.textContent).toBe("Pages");
    expect(page.querySelectorAll(".phone-bone-row")).toHaveLength(4);
    expect(page.querySelector('[role="status"]')?.textContent).toBe("Opening Thesis…");
    expect(page.querySelector(".phone-bones")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(page.querySelector("nav")?.textContent).toBe("Tabs");
    expect(page.querySelector("button")?.textContent).toBe("Your projects");
  });

  it("draws a grey title while the title isn't known", () => {
    const page = mount(<PhoneSkeleton icon="i" place="Binder" status="Opening…" />);
    expect(page.querySelector("h1")).toBeNull();
    expect(page.querySelector(".phone-bone-title")).not.toBeNull();
  });
});

describe("a list that is pulled down", () => {
  const pull = (page: HTMLElement, to: number) => {
    const list = page.querySelector(".phone-scroll")!;
    touch(list, "touchstart", 100);
    touch(list, "touchmove", to);
    touch(list, "touchend", to);
  };

  it("loads again once it is let go far enough, and turns until that is done", async () => {
    let done = () => {};
    const onRefresh = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
    const page = mount(
      <PullToRefresh onRefresh={onRefresh} label="Loading again…">
        <p>Rows</p>
      </PullToRefresh>,
    );
    const mark = page.querySelector(".phone-pull-mark")!;

    pull(page, 160);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(mark.hasAttribute("data-busy")).toBe(false);

    pull(page, 300);
    expect(onRefresh).toHaveBeenCalledOnce();
    expect(mark.hasAttribute("data-busy")).toBe(true);
    expect(page.querySelector('[role="status"]')?.textContent).toBe("Loading again…");

    // A pull while it loads asks nothing more.
    pull(page, 300);
    expect(onRefresh).toHaveBeenCalledOnce();

    done();
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(mark.hasAttribute("data-busy")).toBe(false);
  });

  it("follows the finger, and not while the list is scrolled", () => {
    const onRefresh = vi.fn();
    const page = mount(
      <PullToRefresh onRefresh={onRefresh} label="Loading again…">
        <p>Rows</p>
      </PullToRefresh>,
    );
    const list = page.querySelector<HTMLElement>(".phone-scroll")!;
    const mark = page.querySelector<HTMLElement>(".phone-pull-mark")!;
    touch(list, "touchstart", 100);
    touch(list, "touchmove", 200);
    expect(mark.style.transform).toContain("translateY(45px)");
    touch(list, "touchend", 200);
    expect(mark.getAttribute("style")).toBeNull();

    Object.defineProperty(list, "scrollTop", { value: 40, configurable: true });
    pull(page, 400);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("stops turning when loading failed", async () => {
    const page = mount(
      <PullToRefresh onRefresh={() => Promise.reject(new Error("offline"))} label="…">
        <p>Rows</p>
      </PullToRefresh>,
    );
    pull(page, 300);
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(page.querySelector(".phone-pull-mark")?.hasAttribute("data-busy")).toBe(
      false,
    );
  });
});

describe("the line under a screen's top", () => {
  const screen = (
    <div className="phone-shell">
      <div className="phone-top">Top</div>
      <div className="phone-scroll">Rows</div>
    </div>
  );
  const scrollTo = (list: Element, top: number) => {
    Object.defineProperty(list, "scrollTop", { value: top, configurable: true });
    act(() => void list.dispatchEvent(new Event("scroll")));
  };

  it("shows while the list is scrolled", () => {
    const page = mount(screen);
    const stop = watchScrolled();
    const top = page.querySelector(".phone-top")!;
    const list = page.querySelector(".phone-scroll")!;
    scrollTo(list, 30);
    expect(top.hasAttribute("data-scrolled")).toBe(true);
    scrollTo(list, 0);
    expect(top.hasAttribute("data-scrolled")).toBe(false);
    stop();
    scrollTo(list, 30);
    expect(top.hasAttribute("data-scrolled")).toBe(false);
  });

  it("is the open tab's", () => {
    const views = { a: () => <div className="phone-scroll">A</div>, b: () => <p>B</p> };
    const Screen = ({ active }: { active: "a" | "b" }) => (
      <div className="phone-shell">
        <div className="phone-top">Top</div>
        <TabViews active={active} views={views} />
      </div>
    );
    const page = mount(<Screen active="a" />);
    const top = page.querySelector(".phone-top")!;
    const list = page.querySelector(".phone-scroll")!;
    Object.defineProperty(list, "scrollTop", { value: 80, configurable: true });
    markScrolled(list);
    expect(top.hasAttribute("data-scrolled")).toBe(true);
    act(() => root?.render(<Screen active="b" />));
    expect(top.hasAttribute("data-scrolled")).toBe(false);
    act(() => root?.render(<Screen active="a" />));
    expect(top.hasAttribute("data-scrolled")).toBe(true);
  });
});
