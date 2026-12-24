// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";

const invoke = vi.fn((_command: string, _args?: unknown) => Promise.resolve());
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: unknown) => invoke(command, args),
}));
vi.mock("./phone", () => ({ isPhone: true }));

import { ActionButton } from "./ActionButton";
import { haptic } from "./haptics";
import { openOffline } from "./offline-connect";
import { CheckBox } from "./Parts";
import { TabBar } from "./TabBar";
import { Toasts } from "./Toasts";
import { dismissToast, toast } from "./toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

beforeEach(() => {
  invoke.mockClear();
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  act(() => dismissToast());
  vi.useRealTimers();
});

function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}

describe("haptic", () => {
  it("asks the phone for a tick, a tap or how something ended", () => {
    haptic("select");
    haptic("medium");
    haptic("success");
    expect(invoke.mock.calls).toEqual([
      ["plugin:haptics|selection_feedback", undefined],
      ["plugin:haptics|impact_feedback", { style: "medium" }],
      ["plugin:haptics|notification_feedback", { type: "success" }],
    ]);
  });

  it("stays silent on a phone that can't", async () => {
    invoke.mockRejectedValueOnce(new Error("no haptics"));
    expect(() => haptic("light")).not.toThrow();
    await Promise.resolve();
  });

  it("ticks when another tab is chosen, not on the open one", () => {
    const tabs = [
      { id: "a" as const, label: "Pages", icon: <svg /> },
      { id: "b" as const, label: "Recent", icon: <svg /> },
    ];
    const page = mount(
      <TabBar tabs={tabs} active="a" onSelect={() => {}} label="Views" />,
    );
    const [open, other] = page.querySelectorAll("button");
    act(() => open!.click());
    expect(invoke).not.toHaveBeenCalled();
    act(() => other!.click());
    expect(invoke).toHaveBeenCalledWith("plugin:haptics|selection_feedback", undefined);
  });

  it("taps when something is ticked off", () => {
    const page = mount(
      <CheckBox checked={false} label="Mark as done" onChange={() => {}} />,
    );
    act(() => page.querySelector("button")!.click());
    expect(invoke).toHaveBeenCalledWith("plugin:haptics|impact_feedback", {
      style: "light",
    });
  });
});

describe("Toasts", () => {
  it("shows a message at the foot and takes it away by itself", () => {
    const page = mount(<Toasts />);
    expect(page.querySelector('[role="status"]')).not.toBeNull();
    act(() => toast("Deadline added"));
    expect(page.querySelector(".phone-toast")?.textContent).toBe("Deadline added");
    act(() => vi.advanceTimersByTime(2800));
    expect(page.querySelector(".phone-toast")?.hasAttribute("data-leaving")).toBe(true);
    act(() => vi.advanceTimersByTime(200));
    expect(page.querySelector(".phone-toast")).toBeNull();
  });

  it("shows the newest message in place of the one before", () => {
    const page = mount(<Toasts />);
    act(() => toast("First"));
    act(() => toast("Second"));
    expect(page.querySelectorAll(".phone-toast")).toHaveLength(1);
    expect(page.querySelector(".phone-toast")?.textContent).toBe("Second");
  });

  it("takes a step back with Undo, and stays long enough to reach it", () => {
    const undo = vi.fn();
    const page = mount(<Toasts />);
    act(() => toast("Recording removed", { undo }));
    act(() => vi.advanceTimersByTime(5000));
    const button = page.querySelector<HTMLButtonElement>(".phone-toast button");
    expect(button?.textContent).toBe("Undo");
    act(() => button!.click());
    expect(undo).toHaveBeenCalledOnce();
    expect(page.querySelector(".phone-toast")?.hasAttribute("data-leaving")).toBe(true);
  });

  it("reads a failure out at once, with the phone's error pattern", () => {
    const page = mount(<Toasts />);
    act(() => toast("Couldn't send the recording.", { failed: true }));
    expect(page.querySelector(".phone-toast")?.getAttribute("role")).toBe("alert");
    expect(invoke).toHaveBeenCalledWith("plugin:haptics|notification_feedback", {
      type: "error",
    });
  });
});

describe("ActionButton", () => {
  it("shows its label, then what it is doing, then how it ended", () => {
    const button = (state: "idle" | "busy" | "done") => (
      <ActionButton state={state} busyLabel="Saving…" doneLabel="Saved">
        Save
      </ActionButton>
    );
    const page = mount(button("idle"));
    const element = page.querySelector("button")!;
    expect(element.textContent).toBe("Save");
    expect(element.disabled).toBe(false);

    act(() => root?.render(button("busy")));
    expect(element.textContent).toBe("Saving…");
    expect(element.getAttribute("aria-busy")).toBe("true");
    expect(element.disabled).toBe(true);
    expect(element.querySelector(".phone-spinner")).not.toBeNull();

    act(() => root?.render(button("done")));
    expect(element.textContent).toBe("Saved");
    expect(element.hasAttribute("aria-busy")).toBe(false);
    expect(element.disabled).toBe(true);
  });
});

describe("a copy that can't be written", () => {
  it("says so once, and doesn't count the change as saved", async () => {
    vi.useRealTimers();
    let full = false;
    const kept = new Map<string, Uint8Array>();
    const cache = {
      get: (id: string) => Promise.resolve(kept.get(id) ?? null),
      set: (id: string, state: Uint8Array) => {
        if (full) return Promise.reject(new Error("QuotaExceededError"));
        kept.set(id, state);
        return Promise.resolve();
      },
      delete: (id: string) => Promise.resolve(void kept.delete(id)),
    };
    const onUnsaved = vi.fn();
    const doc = new Y.Doc();
    const connect = () => Promise.resolve({ unsynced: () => 0, close: () => {} });
    const open = await openOffline("a", doc, connect as never, cache as never, {
      saveMs: 1,
      onUnsaved,
    });
    const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

    full = true;
    doc.getText("t").insert(0, "one");
    await settled();
    expect(onUnsaved).toHaveBeenCalledOnce();
    expect(open.unsynced()).toBe(1);

    doc.getText("t").insert(0, "two");
    await settled();
    expect(onUnsaved).toHaveBeenCalledOnce();

    full = false;
    doc.getText("t").insert(0, "three");
    await settled();
    expect(open.unsynced()).toBe(0);
    open.close();
  });
});
