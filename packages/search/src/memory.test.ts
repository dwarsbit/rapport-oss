import { describe, expect, it } from "vitest";
import cases from "./cases.json";
import { MemorySearch } from "./memory.js";
import {
  excerptOf,
  parseQuery,
  stem,
  withinEdits,
  type SearchEntry,
  type SearchFilters,
  type SearchScope,
} from "./engine.js";

interface Case {
  about: string;
  query: string;
  scope?: string;
  filters?: SearchFilters;
  first?: string;
  includes?: string[];
  excludes?: string[];
  groups?: string[];
  firstPlace?: string;
  engines?: string[];
}

describe("the shared search cases", async () => {
  const engine = new MemorySearch();
  await engine.set(cases.entries as SearchEntry[]);
  for (const c of cases.cases as Case[]) {
    if (c.engines && !c.engines.includes("memory")) continue;
    it(c.about, () => {
      const results = engine.searchNow({
        text: c.query,
        scope: c.scope as SearchScope | undefined,
        filters: c.filters,
      });
      const items = results.groups.map((group) => group.item);
      if (c.first) expect(items[0]).toBe(c.first);
      for (const item of c.includes ?? []) expect(items).toContain(item);
      for (const item of c.excludes ?? []) expect(items).not.toContain(item);
      if (c.groups) expect(items).toEqual(c.groups);
      if (c.firstPlace) expect(results.groups[0].hits[0].place.kind).toBe(c.firstPlace);
    });
  }
});

describe("MemorySearch", () => {
  it("groups the places of an item, and counts items per scope", async () => {
    const engine = new MemorySearch();
    await engine.set(cases.entries as SearchEntry[]);
    const results = engine.searchNow({ text: "argument" });
    const paper = results.groups.find(
      (group) => group.item === "items/Screen or paper.md",
    );
    expect(paper?.count).toBe(3);
    expect(paper?.hits.map((hit) => hit.place.kind).sort()).toEqual([
      "details",
      "highlight",
      "page",
    ]);
    expect(results.scopes).toEqual({ sources: 1, highlights: 1, topics: 1 });
    expect(results.total).toBe(2);
  });

  it("marks the words that matched in the excerpt", async () => {
    const engine = new MemorySearch();
    await engine.set(cases.entries as SearchEntry[]);
    const group = engine
      .searchNow({ text: "recalled argument " })
      .groups.find((found) => found.item === "items/Screen or paper.md");
    const marked = group!.hits[0].excerpt
      .filter((part) => part.hit)
      .map((part) => part.text);
    expect(marked).toEqual(["recalled", "argument"]);
  });

  it("drops entries that are gone and indexes changed ones again", async () => {
    const engine = new MemorySearch();
    const entries = cases.entries as SearchEntry[];
    await engine.set(entries);
    await engine.set(
      entries
        .filter((entry) => entry.item !== "items/Guest lecture.md")
        .map((entry) =>
          entry.id === "topics/Recall.md" ? { ...entry, text: "Nothing yet." } : entry,
        ),
    );
    expect(engine.searchNow({ text: "phone " }).groups).toEqual([]);
    expect(engine.searchNow({ text: "nothing " }).groups[0].item).toBe(
      "topics/Recall.md",
    );
    expect(engine.size).toBe(entries.length - 1);
  });
});

describe("queries", () => {
  it("reads words, phrases and -words, and the word being typed", () => {
    expect(parseQuery('Okafor "read on paper" -phone rec')).toEqual({
      words: ["read", "on", "paper", "okafor", "rec"],
      typing: true,
      phrases: [["read", "on", "paper"]],
      without: ["phone"],
    });
    expect(parseQuery("Café ").typing).toBe(false);
    expect(parseQuery("Café").words).toEqual(["cafe"]);
  });

  it("stems the common endings", () => {
    expect(stem("studies")).toBe(stem("study"));
    expect(stem("students")).toBe("student");
    expect(stem("reading")).toBe("read");
    expect(stem("analysis")).toBe("analysis");
  });

  it("counts edits, a swap as one", () => {
    expect(withinEdits("studnets", "students", 1)).toBe(true);
    expect(withinEdits("stdents", "students", 1)).toBe(true);
    expect(withinEdits("stdnts", "students", 1)).toBe(false);
  });

  it("cuts an excerpt around the first match", () => {
    const text = `${"Some words before. ".repeat(20)}The pilot ran with 40 students.`;
    const excerpt = excerptOf(text, (word) => word === "pilot");
    expect(excerpt[0].text).toBe("…");
    expect(excerpt.find((part) => part.hit)?.text).toBe("pilot");
  });
});
