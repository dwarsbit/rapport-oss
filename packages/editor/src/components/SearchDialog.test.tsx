// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  MeaningResults,
  SearchEngine,
  SearchGroup,
  SearchResults,
} from "@scholarkit/search";
import { SearchDialog } from "./SearchDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const group = (item: string, meaning = false): SearchGroup => ({
  item,
  title: item,
  meta: "",
  scope: "sources",
  count: 1,
  hits: [
    {
      entry: item,
      scope: "sources",
      place: { kind: "notes" },
      excerpt: [{ text: item }],
    },
  ],
  ...(meaning ? { meaning: true } : {}),
});

const words: SearchResults = {
  groups: [group("Screen or paper"), group("E-reader")],
  scopes: { sources: 2 },
  total: 2,
};
const meant: MeaningResults = {
  groups: [group("The reading student", true), group("Screen or paper", true)],
  scopes: { sources: 2 },
  total: 2,
  ready: true,
};

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

async function open(engine: SearchEngine, meaning: boolean) {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <SearchDialog
        engine={engine}
        initial="remember less"
        label="Search the binder"
        placeholder=""
        hint=""
        none={() => "No items match"}
        meaning={meaning}
        meaningOffer={<span>With Plus</span>}
        onOpen={() => {}}
        onClose={() => {}}
      />,
    ),
  );
}

const titles = () =>
  [...document.querySelectorAll('[role="option"]')].map(
    (row) => row.querySelector(".truncate")?.textContent,
  );

describe("SearchDialog by meaning", () => {
  it("blends meaning results into the word results a moment later, marked", async () => {
    vi.useFakeTimers();
    const searchMeaning = vi.fn(async () => meant);
    await open({ search: async () => words, searchMeaning }, true);
    await act(async () => vi.advanceTimersByTime(100));
    expect(titles()).toEqual(["Screen or paper", "E-reader"]);
    expect(searchMeaning).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(400));
    expect(searchMeaning).toHaveBeenCalledOnce();
    // The selected item keeps its place; an item the words found keeps its word result.
    expect(titles()).toEqual(["Screen or paper", "The reading student", "E-reader"]);
    const marks = document.body.textContent ?? "";
    expect(marks.match(/Same meaning/g)).toHaveLength(1);
    expect(marks).not.toContain("With Plus");
  });

  it("offers Plus, and doesn't ask, where search by meaning is off", async () => {
    vi.useFakeTimers();
    const searchMeaning = vi.fn(async () => meant);
    await open({ search: async () => words, searchMeaning }, false);
    await act(async () => vi.advanceTimersByTime(1000));
    expect(searchMeaning).not.toHaveBeenCalled();
    expect(titles()).toEqual(["Screen or paper", "E-reader"]);
    expect(document.body.textContent).toContain("With Plus");
  });

  it("says when the binder is still getting ready", async () => {
    vi.useFakeTimers();
    await open(
      {
        search: async () => words,
        searchMeaning: async () => ({ ...meant, groups: [], ready: false }),
      },
      true,
    );
    await act(async () => vi.advanceTimersByTime(500));
    expect(document.body.textContent).toContain("Getting ready to search by meaning");
  });
});
