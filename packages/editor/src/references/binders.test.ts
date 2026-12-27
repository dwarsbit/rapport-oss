// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  binderItemAddress,
  binderReference,
  searchBinders,
  setBinderChoice,
  setBinderSource,
  type BinderSource,
  type BinderWork,
} from "./binders";
import { checkReferences } from "./context";
import { readBibliography, writeBibliography } from "./reference";

const work: BinderWork = {
  type: "article",
  author: ["Okafor, Nkem", "Brandt, Sofie"],
  editor: [],
  title: "Screen or paper: how first-year students read course texts",
  year: "2021",
  container: "Journal of Higher Education Research",
  publisher: "",
  place: "",
  volume: "14",
  issue: "2",
  pages: "112-131",
  doi: "10.1000/jher.2021.0042",
  url: "",
  isbn: "",
  arxiv: "",
  pmid: "",
  binder: "AbCdEfGhIjKlMnOpQrStUv",
  binderName: "Reading habits",
  item: "file-1",
  path: "items/Screen or paper.md",
  version: "v1",
};

function source(change: Partial<BinderSource> = {}): BinderSource {
  return {
    binders: async () => [
      {
        id: work.binder,
        name: "Reading habits",
        owner: { id: "me", name: "Me" },
        shared: false,
        works: 1,
      },
      {
        id: "OtherBinderIdOtherBind",
        name: "Thesis",
        owner: { id: "me", name: "Me" },
        shared: false,
        works: 3,
      },
    ],
    search: vi.fn(async () => [work]),
    check: vi.fn(async () => []),
    checkCitations: vi.fn(async () => ({ citations: [], meaning: "not_asked" })),
    paperNotices: vi.fn(async () => ({ notices: [], current: "" })),
    findReferences: vi.fn(),
    open: vi.fn(),
    ...change,
  };
}

beforeEach(() => {
  localStorage.clear();
  setBinderChoice({ on: true, off: [] });
});
afterEach(() => setBinderSource(null));

describe("citing from binders", () => {
  it("makes a reference that keeps where the work is", () => {
    const ref = binderReference(work, ["okafor2021"]);
    expect(ref.key).toBe("okafor2021a");
    expect(ref.binder).toEqual({
      id: work.binder,
      name: "Reading habits",
      item: "file-1",
      path: "items/Screen or paper.md",
      version: "v1",
    });
    // The link survives the page's Markdown.
    expect(readBibliography(writeBibliography([ref]))).toEqual([ref]);
  });

  it("searches the binders Settings leaves on", async () => {
    expect(await searchBinders("okafor")).toEqual([]);
    const way = source();
    setBinderSource(way);
    expect(await searchBinders("okafor")).toEqual([work]);
    expect(way.search).toHaveBeenLastCalledWith("okafor");
    setBinderChoice({ on: true, off: [work.binder] });
    await searchBinders("okafor");
    expect(way.search).toHaveBeenLastCalledWith("okafor", ["OtherBinderIdOtherBind"]);
    setBinderChoice({ on: false, off: [] });
    expect(await searchBinders("okafor")).toEqual([]);
  });

  it("says when a cited work changed in its binder, or went away", async () => {
    const cited = binderReference(work, []);
    const gone = { ...binderReference({ ...work, item: "file-2" }, []), key: "gone" };
    const elsewhere = {
      ...binderReference({ ...work, binder: "SomeoneElsesBinderIdXy" }, []),
      key: "elsewhere",
    };
    const fresh = { ...work, pages: "112-134", version: "v2" };
    setBinderSource(
      source({
        check: async () => [
          { binder: work.binder, item: "file-1", state: "found", work: fresh },
          { binder: work.binder, item: "file-2", state: "missing" },
        ],
      }),
    );
    const states = await checkReferences([cited, gone, elsewhere]);
    expect(states.get(cited.key)).toMatchObject({
      state: "changed",
      origin: "binder",
      fresh: { key: cited.key, pages: "112-134", binder: { version: "v2" } },
    });
    expect(states.get("gone")).toEqual({ state: "missing", origin: "binder" });
    // A binder this account can't open says nothing.
    expect(states.has("elsewhere")).toBe(false);
  });

  it("stays quiet when only the version changed", async () => {
    const cited = binderReference(work, []);
    setBinderSource(
      source({
        check: async () => [
          {
            binder: work.binder,
            item: "file-1",
            state: "found",
            work: { ...work, version: "v2" },
          },
        ],
      }),
    );
    expect((await checkReferences([cited])).size).toBe(0);
  });

  it("opens the item in Binder in the browser", () => {
    expect(
      binderItemAddress({
        id: work.binder,
        name: "",
        item: "file-1",
        path: "items/Screen or paper.md",
        version: "v1",
      }),
    ).toBe(`/binder/projects/${work.binder}?item=items%2FScreen+or+paper.md`);
    expect(
      binderItemAddress(
        { id: "b1", name: "", item: "f1", path: "items/Republic.md", version: "v1" },
        "518c–d",
      ),
    ).toBe("/binder/projects/b1?item=items%2FRepublic.md&ref=518c%E2%80%93d");
  });

  it("names the passage a citation check opens, by the start of its words", () => {
    const link = {
      id: work.binder,
      name: "",
      item: "file-1",
      path: "items/On Liberty.md",
      version: "v1",
    };
    const address = new URL(
      binderItemAddress(link, {
        page: 6,
        unit: "page",
        text: `even opinions lose\ntheir immunity ${"word ".repeat(120)}`,
        from: "cursive",
      }),
      "https://app.example",
    );
    expect(address.searchParams.get("page")).toBe("6");
    expect(address.searchParams.get("from")).toBe("cursive");
    const text = address.searchParams.get("text") ?? "";
    expect(text.startsWith("even opinions lose their immunity word")).toBe(true);
    expect(text.length).toBeLessThanOrEqual(400);
    expect(text.endsWith("word")).toBe(true);
    expect(binderItemAddress(link, { page: 3, unit: "chapter", text: "x" })).toContain(
      "chapter=3",
    );
  });
});
