// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeDocPage } from "@scholarkit/editor/lib/project-doc";
import { openMenu, ContextMenuHost } from "@scholarkit/menu";
import { Toasts, dismissToast } from "@scholarkit/mobile";
import type * as Y from "yjs";
import type { Recording } from "@/lib/server";

const PAGES: Record<string, string> = {
  "interviews/P06.md": "---\ntitle: P06\nspeakers: [You, P06]\n---\n",
  "interviews/P06.transcript.md":
    "---\ntranscript-of: P06.md\n---\n\n[00:00] **You:** How was it?\n\n[00:07] **P06:** Busy. Did you get help? Yes, from Karin.\n\n[00:30] **P06:** She was next door.\n",
};
let doc: Y.Doc;
const connect = vi.hoisted(() => vi.fn());
vi.mock("@scholarkit/editor/lib/sync", () => ({ connectToServer: connect }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));

import { Check } from "./Check";
import { PhoneCheck } from "./phone/PhoneCheck";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const recording = {
  id: "r6",
  name: "P06",
  status: "done",
  binder: { id: "b1", name: "Teachers" },
  item: "interviews/P06.md",
  seconds: 40,
  speakers: ["You", "P06"],
} as unknown as Recording;

let root: Root;
let host: HTMLElement;
const show = async (screen: ReactNode) => {
  await act(async () => root.render(screen));
};
beforeEach(() => {
  connect.mockImplementation(async (_id: string, opened: Y.Doc) => {
    doc = opened;
    for (const [path, source] of Object.entries(PAGES)) writeDocPage(doc, path, source);
    return { close: () => {}, unsynced: () => 0, onUnsynced: () => () => {} };
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  dismissToast();
});

const fields = () => [...host.querySelectorAll("textarea")];
const shown = () => fields().map((field) => field.value);
const button = (name: string, within: ParentNode = document) =>
  [...within.querySelectorAll<HTMLElement>("button, [role=menuitem]")].find(
    (one) => (one.getAttribute("aria-label") ?? one.textContent) === name,
  )!;
const click = (element: Element) =>
  act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
const cursor = (index: number, before: string) => {
  const field = fields()[index]!;
  act(() => {
    field.focus();
    const at = field.value.indexOf(before);
    field.setSelectionRange(at, at);
  });
  return field;
};
const press = (field: Element, key: string, init: KeyboardEventInit = {}) =>
  act(async () => {
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
    );
  });
const type = (field: HTMLTextAreaElement | HTMLInputElement, value: string) =>
  act(async () => {
    const proto = Object.getPrototypeOf(field) as object;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const saved = async (path: string) => {
  const { readPages } = await import("@scholarkit/editor/lib/project-doc");
  return readPages(doc)[path]!;
};

describe("checking turns in the browser", () => {
  beforeEach(() =>
    show(
      <>
        <Check recording={recording} menu={null} account={null} onChange={() => {}} />
        <ContextMenuHost />
      </>,
    ),
  );

  it("splits with Enter what was just typed, asks whose both parts are, and undoes", async () => {
    const field = fields()[1]!;
    await type(field, "Very busy. Did you get help? Yes, from Karin.");
    await press(cursor(1, "Did"), "Enter");
    expect(shown().slice(1, 3)).toEqual([
      "Very busy.",
      "Did you get help? Yes, from Karin.",
    ]);
    expect(document.activeElement).toBe(fields()[2]);
    const choices = host.querySelectorAll("[data-speaker-choice]");
    expect(choices).toHaveLength(2);
    await click(button("You", choices[1]));
    expect(await saved("interviews/P06.transcript.md")).toMatch(
      /\[00:07\] \*\*P06:\*\* Very busy\.\n\n\[00:0\d\] \*\*You:\*\* Did you/,
    );
    expect(host.querySelector("[data-speaker-choice]")).toBeNull();
    await click(button("Undo"));
    expect(host.querySelectorAll(".turn-speaker")[2]!.textContent).toBe("P06");
  });

  it("joins with Backspace at the start, and takes it back with Ctrl+Z", async () => {
    await press(cursor(2, "She"), "Backspace");
    expect(shown()).toEqual([
      "How was it?",
      "Busy. Did you get help? Yes, from Karin. She was next door.",
    ]);
    const field = fields()[1]!;
    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe(
      "Busy. Did you get help? Yes, from Karin.".length,
    );
    await press(field, "z", { ctrlKey: true });
    expect(shown()[2]).toBe("She was next door.");
  });

  it("doesn't split while an input method picks a word", async () => {
    await press(cursor(1, "Did"), "Enter", { isComposing: true });
    expect(shown()).toHaveLength(3);
  });

  it("gives a turn to a new speaker", async () => {
    await click(host.querySelectorAll(".turn-speaker")[2]!);
    await click(button("New speaker…"));
    const name = host.querySelector<HTMLInputElement>("[data-speaker-choice] input")!;
    await type(name, "Karin");
    await press(name, "Enter");
    expect(await saved("interviews/P06.md")).toContain("speakers: [You, P06, Karin]");
    expect(host.querySelectorAll(".turn-speaker")[2]!.textContent).toBe("Karin");
  });

  it("gives selected words to another speaker with the bar", async () => {
    const field = fields()[1]!;
    await act(async () => {
      field.focus();
      field.setSelectionRange(6, 23);
      field.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", bubbles: true }));
    });
    const bar = host.querySelector("[data-give-bar]")!;
    expect(bar.textContent).toBe("Give toYouNew…");
    await click(button("You", bar));
    expect(shown().slice(1, 4)).toEqual([
      "Busy.",
      "Did you get help?",
      "Yes, from Karin.",
    ]);
  });

  it("has the same in the turn's menu", async () => {
    await click(button("Change this turn", host.querySelectorAll("li")[0]));
    const items = () =>
      openMenu()!.entries.flatMap((entry) =>
        typeof entry === "object" && "label" in entry
          ? [`${entry.disabled ? "-" : "+"} ${entry.label}`]
          : [],
      );
    expect(items()).toEqual([
      "+ Give to",
      "- Split at the cursor",
      "- Join with the turn above",
      "+ Join with the turn below",
    ]);
    await click(button("Join with the turn below"));
    expect(shown()[0]).toBe("How was it? Busy. Did you get help? Yes, from Karin.");
  });
});

describe("checking turns on the phone", () => {
  beforeEach(() =>
    show(
      <>
        <PhoneCheck
          recording={recording}
          server={{} as never}
          connect={connect}
          onBack={() => {}}
          onChange={() => {}}
        />
        <Toasts />
      </>,
    ),
  );

  it("asks who says a turn", async () => {
    await click(host.querySelectorAll(".rapport-turn-speaker")[2]!);
    expect(document.querySelector("[role=dialog]")!.textContent).toContain(
      "She was next door.",
    );
    await click(button("You", document.querySelector("[role=dialog]")!));
    expect(host.querySelector(".phone-toast")!.textContent).toBe(
      "Turn given to YouUndo",
    );
    expect(document.querySelector("[role=dialog]")).toBeNull();
    await click(button("Undo"));
    expect(await saved("interviews/P06.transcript.md")).toBe(
      PAGES["interviews/P06.transcript.md"],
    );
  });

  it("splits and joins from the bar above the keyboard", async () => {
    expect(button("Mark as checked")).toBeTruthy();
    cursor(1, "Yes");
    expect(button("Mark as checked")).toBeUndefined();
    await click(button("Split here"));
    expect(shown()[2]).toBe("Yes, from Karin.");
    expect(document.activeElement).toBe(fields()[2]);
    await click(button("Join with above"));
    expect(shown()).toEqual([
      "How was it?",
      "Busy. Did you get help? Yes, from Karin.",
      "She was next door.",
    ]);
    await click(button("Hide the keyboard"));
    expect(button("Mark as checked")).toBeTruthy();
  });
});
