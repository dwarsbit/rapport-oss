import { describe, expect, it } from "vitest";
import cases from "./cases.json";
import {
  IndexSearch,
  matcherOf,
  type IndexEntry,
  type SearchIndexBackend,
} from "./indexed.js";
import { MemorySearch } from "./memory.js";
import type { SearchEntry } from "./engine.js";

const entries = cases.entries as SearchEntry[];

/** An index that keeps entries in a map and finds them with the memory engine. */
function fakeIndex(held: Record<string, string> = {}) {
  const kept = new Map<string, IndexEntry>();
  const sent: string[][] = [];
  const memory = new MemorySearch();
  let failing = false;
  const backend: SearchIndexBackend = {
    hashes: () => Promise.resolve({ ...held }),
    update: async (list, removed) => {
      if (failing) throw new Error("index failed");
      sent.push(list.map((entry) => entry.id));
      for (const id of removed) {
        kept.delete(id);
        delete held[id];
      }
      for (const entry of list) {
        kept.set(entry.id, entry);
        held[entry.id] = entry.hash;
      }
      await memory.set(entries.filter((entry) => kept.has(entry.id)));
    },
    query: async ({ text }) => {
      if (failing) throw new Error("index failed");
      const results = await memory.search({ text, limit: 1000 });
      return results.groups.flatMap((group) =>
        group.hits.map((hit, at) => ({ id: hit.entry, score: 10 - at })),
      );
    },
  };
  return { backend, sent, held, fail: () => (failing = true) };
}

describe("IndexSearch", () => {
  it("sends only the entries that changed", async () => {
    const index = fakeIndex();
    const engine = new IndexSearch(index.backend);
    await engine.set(entries);
    expect(index.sent.flat()).toHaveLength(entries.length);
    index.sent.length = 0;
    const changed = { ...entries[0], text: `${entries[0].text} More.` };
    await engine.set([changed, ...entries.slice(1)]);
    expect(index.sent).toEqual([[changed.id]]);
  });

  it("knows what the index kept from last time", async () => {
    const first = fakeIndex();
    await new IndexSearch(first.backend).set(entries);
    const again = fakeIndex({ ...first.held });
    await new IndexSearch(again.backend).set(entries);
    expect(again.sent).toEqual([]);
  });

  it("groups what the index finds, with excerpts", async () => {
    const engine = new IndexSearch(fakeIndex().backend);
    await engine.set(entries);
    const results = await engine.search({ text: "argument" });
    const paper = results.groups.find(
      (group) => group.item === "items/Screen or paper.md",
    );
    expect(paper?.count).toBe(3);
    expect(paper?.hits[0].excerpt.some((part) => part.hit)).toBe(true);
  });

  it("falls back to the memory engine when the index fails", async () => {
    const index = fakeIndex();
    const engine = new IndexSearch(index.backend);
    await engine.set(entries);
    index.fail();
    const results = await engine.search({ text: "students" });
    expect(engine.failed).toBe(true);
    expect(results.groups.length).toBeGreaterThan(0);
  });
});

describe("matcherOf", () => {
  it("marks words, their forms, starts and typos", () => {
    const matches = matcherOf("student recal");
    expect(matches("studenten")).toBe(true);
    expect(matches("students")).toBe(true);
    expect(matches("recall")).toBe(true);
    expect(matches("paper")).toBe(false);
    expect(matcherOf("studnets ")("students")).toBe(true);
  });
});
