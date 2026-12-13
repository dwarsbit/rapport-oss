import { describe, expect, it } from "vitest";
import type { SearchEntry, SearchGroup, SearchResults } from "./engine.js";
import { blendResults, meaningResults, passageBody, passagesOf } from "./meaning.js";

const entry = (
  id: string,
  text: string,
  over: Partial<SearchEntry> = {},
): SearchEntry => ({
  id,
  item: id.split("#")[0],
  scope: "sources",
  place: { kind: "page", n: 1 },
  title: "Screen or paper",
  byline: "Okafor and Brandt",
  text,
  ...over,
});

const group = (item: string, meaning = false): SearchGroup => ({
  item,
  title: item,
  meta: "",
  scope: "sources",
  count: 1,
  hits: [],
  ...(meaning ? { meaning: true } : {}),
});
const results = (items: string[], meaning = false): SearchResults => ({
  groups: items.map((item) => group(item, meaning)),
  scopes: { sources: items.length },
  total: items.length,
});

describe("search by meaning", () => {
  it("cuts an entry into passages at sentences, with the title first", () => {
    const sentence = `${"word ".repeat(59)}end.`;
    const passages = passagesOf(entry("a#page=1", Array(8).fill(sentence).join(" ")));
    expect(passages.map((p) => p.key)).toEqual([
      "a#page=1~0",
      "a#page=1~1",
      "a#page=1~2",
    ]);
    expect(passages[0].text.split("\n")[0]).toBe("Screen or paper");
    expect(passageBody(passages[0].text).split(" ")).toHaveLength(180);
    expect(passagesOf(entry("a#page=1", sentence))[0].hash).toBe(
      passagesOf(entry("a#page=1", sentence))[0].hash,
    );
  });

  it("leaves out an item's details line and empty text", () => {
    expect(
      passagesOf(entry("a", "2021 · Article", { place: { kind: "details" } })),
    ).toEqual([]);
    expect(passagesOf(entry("a#page=2", "  "))).toEqual([]);
  });

  it("groups passages per item, the best of an entry's passages counting", () => {
    const found = meaningResults(
      [
        { entry: entry("a#page=1", "x"), text: "T\nfirst", score: 0.8 },
        { entry: entry("a#page=1", "x"), text: "T\nsecond", score: 0.9 },
        {
          entry: entry("b#page=1", "x", { item: "b", kind: "book" }),
          text: "T\nother",
          score: 0.85,
        },
      ],
      undefined,
      { kind: "book" },
    );
    expect(found.groups.map((g) => [g.item, g.meaning])).toEqual([["b", true]]);
    expect(found.groups[0].hits[0].excerpt).toEqual([{ text: "other" }]);
  });

  it("blends meaning results in by rank, after the words' best", () => {
    const blended = blendResults(results(["a", "b"]), results(["c", "a", "d"], true));
    expect(blended.groups.map((g) => g.item)).toEqual(["a", "c", "b", "d"]);
    expect(blended.groups[0].meaning).toBeUndefined();
    expect(blended.total).toBe(4);
  });

  it("keeps the selected item where it was", () => {
    const blended = blendResults(results(["a", "b"]), results(["c", "d"], true), "b");
    expect(blended.groups.map((g) => g.item)).toEqual(["a", "b", "c", "d"]);
  });
});
