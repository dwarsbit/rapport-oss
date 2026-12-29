// @vitest-environment happy-dom
import {
  currentTasks,
  startTask,
  type AskTurn,
  type TaskReply,
} from "@scholarkit/account-menu";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CellValue, Entry, Field, FillHost } from "../lib/database";
import { DatabaseView } from "./DatabaseView";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sample: Field = { key: "sample", name: "Sample", kind: "number" };
const entryOf = (name: string): Entry => ({
  path: `Reading/${name}.md`,
  title: name,
  values: { sample: null },
  words: 0,
  excerpt: "",
});

let host: HTMLElement;
let root: Root;
/** The questions that are out, each with how to answer it. */
let asked: ((answer: string) => void)[] = [];
const ask: AskTurn = () =>
  new Promise<TaskReply>((resolve) => {
    asked.push((content) => resolve({ role: "assistant", content }));
  });

const place = { project: "p1" };
const fill: FillHost = {
  app: "cursive",
  place,
  start: async (path, field, _ask, entries) => {
    await startTask(
      {
        app: "cursive",
        kind: "fill",
        name: "Sample",
        place: { ...place, path },
        data: { field, entries: entries.map((entry) => entry.path) },
        work: { kind: "turns", turns: entries.map(() => ({ messages: [] })) },
      },
      ask,
    );
  },
};

const set = vi.fn<(path: string, value: CellValue) => void>();

function Table() {
  const [entries, setEntries] = useState(() => ["Logg", "Dietvorst"].map(entryOf));
  return (
    <DatabaseView
      path="Reading.md"
      fill={fill}
      settings={{ properties: [sample], views: [{ name: "Table", type: "table" }] }}
      entries={entries}
      onSettings={() => {}}
      onSetValue={(path, field, value) => {
        set(path, value);
        setEntries((now) =>
          now.map((entry) =>
            entry.path === path
              ? { ...entry, values: { ...entry.values, [field.key]: value } }
              : entry,
          ),
        );
      }}
      onRename={() => {}}
      onCreate={() => null}
      onOpen={() => {}}
      onDelete={() => {}}
    />
  );
}

const show = () => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  return act(async () => root.render(<Table />));
};
const close = () => {
  act(() => root.unmount());
  host.remove();
};
const button = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("button")].find(
    (one) =>
      one.textContent?.trim() === label || one.getAttribute("aria-label") === label,
  );
const click = (label: string) =>
  act(async () => {
    expect(button(label), label).toBeTruthy();
    button(label)!.click();
  });
const bar = () => host.querySelector(".db-fill-bar")?.textContent ?? null;

beforeEach(async () => {
  localStorage.clear();
  asked = [];
  set.mockClear();
  await show();
});
afterEach(close);

describe("filling in a property", () => {
  it("goes on with the database closed, and keeps what was decided", async () => {
    await act(async () =>
      fill.start("Reading.md", sample, "", ["Logg", "Dietvorst"].map(entryOf)),
    );
    expect(bar()).toContain("0 of 2");
    await act(async () => asked[0]!("N = 1,260"));
    expect(button("Accept 1,260")).toBeTruthy();

    close();
    await act(async () => asked[1]!("300"));
    await show();
    expect(bar()).toContain("2 suggestions for Sample");

    await click("Accept 1,260");
    expect(set).toHaveBeenCalledWith("Reading/Logg.md", 1260);
    expect(bar()).toContain("1 suggestion for Sample");
    await click("Reject 300");
    // Nothing left to decide: it's gone, here and from the list of what is ready.
    expect(bar()).toBeNull();
    expect(currentTasks()).toEqual([]);
    expect(set).toHaveBeenCalledTimes(1);
  });

  it("says which pages have no answer", async () => {
    await act(async () => fill.start("Reading.md", sample, "", [entryOf("Logg")]));
    await act(async () => asked[0]!("UNKNOWN"));
    expect(bar()).toContain("1 page doesn't say");
    await click("Close");
    expect(currentTasks()).toEqual([]);
  });
});
