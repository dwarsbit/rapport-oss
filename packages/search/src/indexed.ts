import { MemorySearch, sameEntry } from "./memory.js";
import type { VectorMeaning } from "./vectors.js";
import {
  excerptOf,
  groupResults,
  NO_RESULTS,
  parseQuery,
  stem,
  typosAllowed,
  withinEdits,
  type MeaningResults,
  type SearchEngine,
  type SearchEntry,
  type SearchFilters,
  type SearchMatch,
  type SearchQuery,
  type SearchResults,
} from "./engine.js";

/** An entry as an index keeps it: the fields it searches, and a hash to compare. */
export type IndexEntry = Omit<SearchEntry, "place" | "meta" | "scope"> & {
  hash: string;
};

/**
 * An index that keeps the entries itself, such as the desktop apps' Tantivy
 * index (`@scholarkit/search-index`): it finds entries, the app groups them.
 */
export interface SearchIndexBackend {
  /** Every entry the index holds, by id, with its hash. */
  hashes(): Promise<Record<string, string>>;
  /** Writes `entries` in place of any with the same id, and takes out `removed`. */
  update(entries: IndexEntry[], removed: string[]): Promise<void>;
  /** The entries that match, best first. */
  query(query: {
    text: string;
    filters?: SearchFilters;
  }): Promise<Array<{ id: string; score: number }>>;
}

/** How many entries go to the index at once. */
const BATCH = 400;

/** A short hash of an entry's searched fields, to tell what changed since last time. */
export function hashOf(entry: SearchEntry): string {
  const text = JSON.stringify([
    entry.item,
    entry.title,
    entry.byline,
    entry.text,
    entry.kind ?? null,
    entry.status ?? null,
    entry.tags ?? [],
    entry.year ?? null,
  ]);
  // cyrb53: fast, and enough to tell two versions of an entry apart.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const toIndex = (entry: SearchEntry): IndexEntry => ({
  id: entry.id,
  item: entry.item,
  title: entry.title,
  byline: entry.byline,
  text: entry.text,
  ...(entry.kind ? { kind: entry.kind } : {}),
  ...(entry.status ? { status: entry.status } : {}),
  tags: entry.tags ?? [],
  ...(entry.year ? { year: entry.year } : {}),
  hash: hashOf(entry),
});

/**
 * Which words of an excerpt to mark for a query: the words as typed, their
 * forms, the start of a word for the one being typed, and words a letter or
 * two off. The index finds forms in more languages than `stem` knows, so a
 * word that starts with a query word counts too (“Studenten” for “Student”).
 */
export function matcherOf(text: string): (word: string) => boolean {
  const parsed = parseQuery(text);
  const last = parsed.words.length - 1;
  const words = parsed.words.map((word, at) => ({
    word,
    stem: stem(word),
    typos: typosAllowed(word),
    start: (parsed.typing && at === last) || word.length >= 4,
  }));
  return (found) =>
    words.some(
      (q) =>
        found === q.word ||
        stem(found) === q.stem ||
        (q.start && found.startsWith(q.word)) ||
        (q.typos > 0 && withinEdits(found, q.word, q.typos)),
    );
}

/**
 * A search engine on an index that keeps the entries itself. It sends the
 * index only the entries that changed, and falls back to the memory engine
 * when the index fails.
 */
export class IndexSearch implements SearchEngine {
  private entries = new Map<string, SearchEntry>();
  /** What the index holds, by id: unknown until it is asked once. */
  private held: Map<string, string> | null = null;
  private fallback: MemorySearch | null = null;
  private version = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly backend: SearchIndexBackend,
    /** Search by meaning on the vectors file next to the index, where the app has one. */
    private readonly meaning?: VectorMeaning,
  ) {}

  /** Whether the index failed and the memory engine answers instead. */
  get failed() {
    return this.fallback !== null;
  }

  /**
   * Makes the index hold exactly these entries. A later call takes over
   * from one still running; calls run one after the other.
   */
  set(entries: SearchEntry[]): Promise<void> {
    this.meaning?.set(entries);
    const version = ++this.version;
    this.queue = this.queue.then(() => this.sync(entries, version));
    return this.queue;
  }

  private async sync(entries: SearchEntry[], version: number) {
    if (version !== this.version) return;
    if (this.fallback) {
      this.entries = new Map(entries.map((entry) => [entry.id, entry]));
      return this.fallback.set(entries);
    }
    try {
      this.held ??= new Map(Object.entries(await this.backend.hashes()));
      const held = this.held;
      const previous = this.entries;
      const next = new Map(entries.map((entry) => [entry.id, entry]));
      const removed = [...held.keys()].filter((id) => !next.has(id));
      const changed: IndexEntry[] = [];
      for (const entry of entries) {
        const had = previous.get(entry.id);
        if (had && held.has(entry.id) && sameEntry(had, entry)) continue;
        const indexed = toIndex(entry);
        if (held.get(entry.id) !== indexed.hash) changed.push(indexed);
      }
      this.entries = next;
      for (const id of removed) held.delete(id);
      if (removed.length) await this.backend.update([], removed);
      for (let at = 0; at < changed.length; at += BATCH) {
        // A newer list takes over; what was sent so far stays.
        if (version !== this.version) return;
        const batch = changed.slice(at, at + BATCH);
        await this.backend.update(batch, []);
        for (const entry of batch) held.set(entry.id, entry.hash);
      }
    } catch (error) {
      console.error(error);
      this.fallback = new MemorySearch();
      await this.fallback.set(entries);
    }
  }

  /** The passages closest in meaning, from the vectors file: none without one. */
  searchMeaning(query: SearchQuery): Promise<MeaningResults | null> {
    return this.meaning?.searchMeaning(query) ?? Promise.resolve(null);
  }

  async search(query: SearchQuery): Promise<SearchResults> {
    if (this.fallback) return this.fallback.search(query);
    if (!parseQuery(query.text).words.length) return NO_RESULTS;
    let hits: Array<{ id: string; score: number }>;
    try {
      hits = await this.backend.query({
        text: query.text,
        ...(query.filters ? { filters: query.filters } : {}),
      });
    } catch (error) {
      console.error(error);
      this.fallback = new MemorySearch();
      await this.fallback.set([...this.entries.values()]);
      return this.fallback.search(query);
    }
    const matches = matcherOf(query.text);
    const found: SearchMatch[] = [];
    for (const hit of hits) {
      // The index may still hold an entry the app has let go of.
      const entry = this.entries.get(hit.id);
      if (!entry) continue;
      found.push({
        entry,
        score: hit.score,
        excerpt: () => excerptOf(entry.text || entry.title, matches),
      });
    }
    return groupResults(found, query.scope, query.limit);
  }
}
