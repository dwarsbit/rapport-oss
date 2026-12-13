// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HelpMenu, SupportProvider } from "./ContactSupport";
import {
  FeedbackProvider,
  RateExperience,
  type FeedbackSubmission,
  type RateExperienceProps,
} from "./Feedback";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.useRealTimers();
});

async function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
}

const text = () => host!.textContent ?? "";
const button = (label: string) =>
  [...host!.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  )!;
const type = (element: HTMLTextAreaElement, value: string) =>
  act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(element) as object,
      "value",
    )!.set!;
    setter.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
const click = (element: HTMLElement) => act(async () => element.click());

const props = (over: Partial<RateExperienceProps> = {}): RateExperienceProps => ({
  app: "binder",
  account: { email: "sam@uni.nl" },
  version: "0.20.0",
  send: vi.fn(async (_: FeedbackSubmission) => {}),
  source: "menu",
  onClose: vi.fn(),
  ...over,
});

describe("RateExperience", () => {
  it("asks a question that fits the rating, and sends it with the message", async () => {
    const p = props();
    await mount(<RateExperience {...p} />);
    expect(text()).toContain("How is Binder working for you?");
    expect(host!.querySelector("textarea")).toBeNull();

    await click(button("Bad"));
    expect(text()).toContain("What went wrong?");
    await click(button("Great"));
    expect(text()).toContain("What do you like most?");
    expect(button("Great").getAttribute("aria-checked")).toBe("true");

    await type(host!.querySelector("textarea")!, "  The reader is calm.  ");
    await click(host!.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    expect(text()).toContain("You can reply to me at sam@uni.nl");
    await click(button("Send"));
    expect(p.send).toHaveBeenCalledWith({
      app: "binder",
      rating: "great",
      source: "menu",
      message: "The reader is calm.",
      mayReply: true,
      version: "0.20.0",
    });
    expect(text()).toContain("Thanks for telling us.");
    await act(async () => vi.advanceTimersByTime(2000));
    expect(p.onClose).toHaveBeenCalled();
  });

  it("sends a rating without a message, and no reply tick", async () => {
    const p = props();
    await mount(<RateExperience {...p} />);
    await click(button("Good"));
    await click(host!.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    await click(button("Send"));
    expect(p.send).toHaveBeenCalledWith({
      app: "binder",
      rating: "good",
      source: "menu",
      version: "0.20.0",
    });
  });

  it("closes in the menu without sending anything", async () => {
    const p = props();
    await mount(<RateExperience {...p} />);
    await click(button("Bad"));
    await click(button("Close"));
    expect(p.send).not.toHaveBeenCalled();
    expect(p.onClose).toHaveBeenCalled();
  });

  it("in the card, the cross tells the server it was closed; Skip sends the rating alone", async () => {
    const closed = props({ app: "waypoint", source: "card" });
    await mount(<RateExperience {...closed} />);
    expect(text()).toContain("How is Waypoint going so far?");
    await click(button("Close"));
    expect(closed.send).toHaveBeenCalledWith({
      app: "waypoint",
      rating: null,
      source: "card",
      version: "0.20.0",
    });
    expect(closed.onClose).toHaveBeenCalled();

    act(() => root?.unmount());
    const skipped = props({ app: "waypoint", source: "card" });
    await mount(<RateExperience {...skipped} />);
    await click(button("Great"));
    await type(host!.querySelector("textarea")!, "Not sent");
    await click(button("Skip"));
    expect(skipped.send).toHaveBeenCalledWith({
      app: "waypoint",
      rating: "great",
      source: "card",
      version: "0.20.0",
    });
  });

  it("shows why sending failed, and keeps the message", async () => {
    const p = props({
      send: vi.fn(async () => {
        throw new Error(
          "You've sent several ratings in the last hour. Try again later.",
        );
      }),
    });
    await mount(<RateExperience {...p} />);
    await click(button("Good"));
    await type(host!.querySelector("textarea")!, "Hello");
    await click(button("Send"));
    expect(host!.querySelector('[role="alert"]')?.textContent).toBe(
      "You've sent several ratings in the last hour. Try again later.",
    );
    expect(host!.querySelector("textarea")!.value).toBe("Hello");
  });
});

describe("FeedbackProvider", () => {
  const guide = {
    label: "Binder on scholarkit.app",
    url: "https://scholarkit.app/binder",
  };

  it("puts Rate your experience in the help menu, above Contact support", async () => {
    const send = vi.fn(async () => {});
    await mount(
      <SupportProvider
        app="binder"
        account={{ email: "sam@uni.nl" }}
        details={{ version: "0.20.0", platform: "web" }}
        send={async () => {}}
      >
        <FeedbackProvider app="binder" account={{ email: "sam@uni.nl" }} send={send}>
          <HelpMenu guide={guide} />
        </FeedbackProvider>
      </SupportProvider>,
    );
    await click(button("Help"));
    const rows = [...host!.querySelectorAll('[role="menuitem"]')].map((r) =>
      r.textContent?.trim(),
    );
    expect(rows.slice(-2)).toEqual(["Rate your experience…", "Contact support…"]);
    await click(button("Rate your experience…"));
    expect(text()).toContain("How is Binder working for you?");
    await click(button("Good"));
    await click(button("Send"));
    expect(send).toHaveBeenCalledWith({
      app: "binder",
      rating: "good",
      source: "menu",
    });
  });

  it("leaves the row out without a provider, or signed out", async () => {
    await mount(<HelpMenu guide={guide} />);
    await click(button("Help"));
    expect(text()).not.toContain("Rate your experience…");
    act(() => root?.unmount());
    const shouldAsk = vi.fn(async () => true);
    await mount(
      <FeedbackProvider
        app="binder"
        account={null}
        send={async () => {}}
        shouldAsk={shouldAsk}
      >
        <HelpMenu guide={guide} />
      </FeedbackProvider>,
    );
    await click(button("Help"));
    expect(text()).not.toContain("Rate your experience…");
    await act(async () => vi.advanceTimersByTime(200_000));
    expect(shouldAsk).not.toHaveBeenCalled();
  });

  it("shows the card a while into the session when the server says so, never over a dialog", async () => {
    const shouldAsk = vi.fn(async () => true);
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    await mount(
      <FeedbackProvider
        app="cursive"
        account={{ email: "sam@uni.nl" }}
        send={async () => {}}
        shouldAsk={shouldAsk}
      />,
    );
    await act(async () => vi.advanceTimersByTime(119_000));
    expect(shouldAsk).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1_000));
    // A dialog is open: it waits.
    expect(shouldAsk).not.toHaveBeenCalled();
    dialog.remove();
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(shouldAsk).toHaveBeenCalledTimes(1);
    expect(host!.querySelector(".feedback-card")).not.toBeNull();
    expect(text()).toContain("How is Cursive going so far?");
  });

  it("shows no card when the server says no", async () => {
    await mount(
      <FeedbackProvider
        app="cursive"
        account={{ email: "sam@uni.nl" }}
        send={async () => {}}
        shouldAsk={async () => false}
      />,
    );
    await act(async () => vi.advanceTimersByTime(130_000));
    expect(host!.querySelector(".feedback-card")).toBeNull();
  });
});
