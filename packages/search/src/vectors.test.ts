import { describe, expect, it } from "vitest";
import cases from "./cases.json";
import type { SearchEntry } from "./engine.js";
import { passagesOf } from "./meaning.js";
import { VectorMeaning, type VectorBackend, type VectorSource } from "./vectors.js";

const entries = cases.entries as SearchEntry[];

/** Four ideas a text can be about: a stand-in for an embedding model. */
const IDEAS = [
  /remember|recall|memory|forget/i,
  /screen|laptop|tablet|digital/i,
  /paper|print|book/i,
  /survey|diary|interview/i,
];
/** A text's vector: the first idea it is about, as the model would weigh it most. */
const vectorOf = (text: string) => {
  const first = IDEAS.findIndex((idea) => idea.test(text));
  return IDEAS.map((_, at) => (at === first ? 1 : 0.05));
};

/** The vectors file in memory, scored as the Rust one scores. */
function memoryBackend() {
  const file = {
    model: "",
    rows: new Map<string, { hash: string; vector: number[] }>(),
  };
  const backend: VectorBackend = {
    held: async () => ({
      model: file.model,
      hashes: Object.fromEntries([...file.rows].map(([key, row]) => [key, row.hash])),
    }),
    update: async (model, passages, removed) => {
      if (model !== file.model) {
        file.rows.clear();
        file.model = model;
      }
      for (const key of removed) file.rows.delete(key);
      for (const passage of passages) file.rows.set(passage.key, passage);
    },
    query: async (vector, limit, minScore) => {
      const unit = (v: number[]) => {
        const length = Math.hypot(...v);
        return v.map((x) => x / length);
      };
      const q = unit(vector);
      return [...file.rows]
        .map(([key, row]) => ({
          key,
          score: (1 + unit(row.vector).reduce((sum, x, i) => sum + x * q[i]!, 0)) / 2,
        }))
        .filter((found) => found.score >= minScore)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    },
  };
  return { file, backend };
}

function localSource() {
  const sent: string[][] = [];
  const source: VectorSource = {
    embed: async (texts) => {
      sent.push(texts);
      return { model: "ideas", vectors: texts.map(vectorOf) };
    },
  };
  return { sent, source };
}

describe("VectorMeaning", () => {
  it("makes vectors only once someone searches by meaning, then finds passages in other words", async () => {
    const { file, backend } = memoryBackend();
    const { sent, source } = localSource();
    const meaning = new VectorMeaning(backend, source);
    meaning.set(entries);
    expect(sent).toEqual([]);
    const first = await meaning.searchMeaning({ text: "how much students recall" });
    expect(first?.ready).toBe(false);
    await meaning.fill();
    const passages = entries.flatMap(passagesOf);
    expect(file.rows.size).toBe(passages.length);
    const found = await meaning.searchMeaning({ text: "how much students recall" });
    expect(found?.ready).toBe(true);
    expect(found?.groups.length).toBeGreaterThan(0);
    expect(found?.groups.every((group) => group.meaning)).toBe(true);
    // Every result is about remembering, in its own words.
    for (const group of found!.groups)
      expect(group.hits.map((hit) => hit.excerpt[0]?.text).join(" ")).toMatch(
        IDEAS[0]!,
      );
  });

  it("embeds again only the passages that changed, and takes out the ones that are gone", async () => {
    const { file, backend } = memoryBackend();
    const { sent, source } = localSource();
    const meaning = new VectorMeaning(backend, source);
    meaning.set(entries);
    await meaning.searchMeaning({ text: "screen" });
    await meaning.fill();
    sent.length = 0;
    const [changed, gone, ...rest] = entries.filter(
      (entry) => passagesOf(entry).length,
    );
    meaning.set([
      { ...changed!, text: `${changed!.text} One more sentence.` },
      ...rest,
    ]);
    await meaning.fill();
    // The query isn't in here: only the changed entry's passages.
    expect(sent.flat().every((text) => text.startsWith(changed!.title))).toBe(true);
    expect([...file.rows.keys()].some((key) => key.startsWith(`${gone!.id}~`))).toBe(
      false,
    );
  });

  it("takes a synced binder's vectors from the server, page by page", async () => {
    const { file, backend } = memoryBackend();
    const passages = entries.flatMap(passagesOf);
    let asked = 0;
    const source: VectorSource = {
      embed: async (texts) => ({ model: "ideas", vectors: texts.map(vectorOf) }),
      vectors: async (offset, limit) => {
        asked++;
        return {
          model: "ideas",
          total: passages.length,
          passages: passages.slice(offset, offset + limit).map((passage) => ({
            passage: passage.key,
            hash: `ideas:${passage.hash}`,
            vector: vectorOf(passage.text),
          })),
        };
      },
    };
    const meaning = new VectorMeaning(backend, source);
    meaning.set(entries);
    await meaning.searchMeaning({ text: "what students forget" });
    await meaning.fill();
    expect(file.rows.size).toBe(passages.length);
    expect(asked).toBeGreaterThan(0);
    const found = await meaning.searchMeaning({ text: "what students forget" });
    expect(found?.groups.length).toBeGreaterThan(0);
  });

  it("stops for the session without Plus or Pro", async () => {
    const { backend } = memoryBackend();
    let asked = 0;
    const source: VectorSource = {
      embed: async () => {
        asked++;
        throw Object.assign(new Error("plus_needed"), { status: 403 });
      },
    };
    const meaning = new VectorMeaning(backend, source);
    meaning.set(entries);
    expect(await meaning.searchMeaning({ text: "recall" })).toBeNull();
    await meaning.fill();
    const before = asked;
    expect(await meaning.searchMeaning({ text: "recall" })).toBeNull();
    expect(asked).toBe(before);
  });
});
