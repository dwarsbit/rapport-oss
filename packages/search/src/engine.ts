/**
 * What every search engine of Binder and Cursive answers to: the index in
 * the desktop app (Tantivy), the one on our server (Meilisearch) and the one
 * kept in memory while those aren't there. The app turns its pages, files and
 * highlights into entries; an engine finds the entries that match a query and
 * groups them by item, with excerpts.
 *
 * The rules all engines keep, checked by `cases.json` in `@scholarkit/search`:
 * - every word of the query must be in the entry or its item's title, in any order;
 * - case and accents aside, and a word's other forms (study, studies) count;
 * - a word of 5 letters or more may have one letter wrong, of 9 or more two;
 * - the last word also matches the start of a word, while it is being typed;
 * - "words in quotes" must stand together, and -word leaves out what has it;
 * - an item's title and authors count for more than its text.
 */

/** Where an entry counts in the dialog's tabs. */
export type SearchScope = "sources" | "notes" | "highlights" | "topics" | "pages";
export const SEARCH_SCOPES: SearchScope[] = [
  "sources",
  "notes",
  "highlights",
  "topics",
  "pages",
];

/** The place in an item an entry stands for. */
export type SearchPlace =
  /** The item's title and details. */
  | { kind: "details" }
  /** The item's notes, or a page's text in Cursive. */
  | { kind: "notes" }
  /** A page of a PDF, from 1. */
  | { kind: "page"; n: number }
  /** A chapter of an EPUB, from 1. */
  | { kind: "chapter"; n: number }
  /** The text of a kept web page. */
  | { kind: "webpage" }
  /** The text read from a picture, kept next to it (see `./extract`). */
  | { kind: "picture" }
  /** A turn of an interview's transcript, at its time in seconds when it has one. */
  | { kind: "transcript"; n: number | null }
  /** A highlight, by its id, on a page or chapter, or at a time in a transcript, when it has one. */
  | {
      kind: "highlight";
      id: string;
      n: number | null;
      unit: "page" | "chapter" | "time";
    }
  /** A topic's page. */
  | { kind: "topic"; name: string };

/** One thing to search: a part of an item, with the item's details to filter on. */
export interface SearchEntry {
  /** Unique in the binder or project, and stable while the entry doesn't change. */
  id: string;
  /** The item (or page) it belongs to: results are grouped on it. */
  item: string;
  scope: SearchScope;
  place: SearchPlace;
  /** The item's title, searched on every entry of it and weighed more. */
  title: string;
  /** The item's authors, or a page's folder: searched and weighed more, as the title. */
  byline: string;
  /** The text, as plain words. */
  text: string;
  /** What the dialog shows after the title: "Okafor and Brandt · 2021 · Article". */
  meta?: string;
  /** For filters; absent where they don't apply. */
  kind?: string;
  status?: string;
  tags?: string[];
  year?: number | null;
}

export interface SearchFilters {
  kind?: string;
  status?: string;
  tag?: string;
  /** Items from this year on. */
  yearFrom?: number;
  /** Items up to this year. */
  yearTo?: number;
}

export interface SearchQuery {
  text: string;
  /** Only entries of this scope; all when absent. */
  scope?: SearchScope;
  filters?: SearchFilters;
  /** The most groups to give; 50 when absent. */
  limit?: number;
}

/** A piece of text, with the words that matched marked. */
export type Excerpt = Array<{ text: string; hit?: boolean }>;

export interface SearchHit {
  entry: string;
  place: SearchPlace;
  scope: SearchScope;
  excerpt: Excerpt;
}

export interface SearchGroup {
  item: string;
  title: string;
  meta: string;
  /** The scope of its best place. */
  scope: SearchScope;
  /** The item's kind, when it has one. */
  kind?: string;
  /** How many of its entries match. */
  count: number;
  /** Its best places, the best first: at most three. */
  hits: SearchHit[];
  /** Found by meaning, not by its words (see `./meaning`). */
  meaning?: boolean;
}

export interface SearchResults {
  groups: SearchGroup[];
  /** How many items match in each scope, whichever scope was asked for. */
  scopes: Partial<Record<SearchScope, number>>;
  /** How many items match in all. */
  total: number;
}

/** What a search by meaning found. */
export interface MeaningResults extends SearchResults {
  /** False while the binder's passages are still being made: nothing is found yet. */
  ready: boolean;
}

export interface SearchEngine {
  search(query: SearchQuery): Promise<SearchResults>;
  /**
   * The passages closest in meaning to the query, where the engine can
   * search by meaning (see `./meaning`). Null when it can't now: without
   * Plus or Pro, offline, or with the assistant's use for the month used up.
   */
  searchMeaning?(query: SearchQuery): Promise<MeaningResults | null>;
}

export const NO_RESULTS: SearchResults = { groups: [], scopes: {}, total: 0 };

/** How many places a result shows under its title. */
export const HITS_SHOWN = 3;

/* ---------- Words ---------- */

/** A word as search compares it: lower case, without accents. */
export const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();

/** The words of a text, with where each starts and ends in it. */
export function wordsOf(
  text: string,
): Array<{ word: string; from: number; to: number }> {
  const words: Array<{ word: string; from: number; to: number }> = [];
  for (const found of text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)) {
    const from = found.index;
    words.push({
      word: fold(found[0]).replace(/['’]/g, ""),
      from,
      to: from + found[0].length,
    });
  }
  return words;
}

/** Just the words of a text, folded: quicker than `wordsOf` when places don't matter. */
export const termsOf = (text: string): string[] =>
  (fold(text).match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) ?? []).map((word) =>
    word.replace(/['’]/g, ""),
  );

/**
 * A word's stem: its common endings taken off, so that “studies”, “study”
 * and “students”, “student” meet. Light, and English first; the desktop and
 * server engines stem per language.
 */
export function stem(word: string): string {
  if (word.length <= 3 || /\d/.test(word)) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(?:ss|us|is)$/.test(word)) return word;
  if (/(?:sh|ch|x|z|ss)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s")) return word.slice(0, -1);
  if (word.endsWith("ing") && word.length > 5) return word.slice(0, -3);
  if (word.endsWith("ed") && word.length > 4) return word.slice(0, -2);
  return word;
}

/** How many letters a word may have wrong and still match. */
export const typosAllowed = (word: string) =>
  word.length >= 9 ? 2 : word.length >= 5 ? 1 : 0;

/**
 * Whether two words are at most `limit` edits apart: a letter added, left
 * out, changed or two swapped.
 */
export function withinEdits(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  if (a === b) return true;
  if (limit === 0) return false;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    rows.push(
      Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
    );
  }
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        value = Math.min(value, rows[i - 2][j - 2] + 1);
      rows[i][j] = value;
      best = Math.min(best, value);
    }
    if (best > limit) return false;
  }
  return rows[a.length][b.length] <= limit;
}

/* ---------- Queries ---------- */

export interface ParsedQuery {
  /** Words that must match, folded. */
  words: string[];
  /** Whether the last word is still being typed: it also matches the start of a word. */
  typing: boolean;
  /** Phrases that must stand together, folded, each as its words. */
  phrases: string[][];
  /** Words whose entries are left out. */
  without: string[];
}

/** A query's words, phrases in quotes and -words. */
export function parseQuery(text: string): ParsedQuery {
  const words: string[] = [];
  const phrases: string[][] = [];
  const without: string[] = [];
  let rest = text.replace(/["“”„]([^"“”„]*)["“”„]?/g, (_whole, inner: string) => {
    const phrase = wordsOf(inner).map((w) => w.word);
    if (phrase.length) {
      phrases.push(phrase);
      words.push(...phrase);
    }
    return " ";
  });
  rest = rest.replace(
    /(^|\s)-([\p{L}\p{N}]+)/gu,
    (_whole, space: string, word: string) => {
      without.push(...wordsOf(word).map((w) => w.word));
      return space;
    },
  );
  const plain = wordsOf(rest).map((w) => w.word);
  words.push(...plain);
  // A word right at the end, without a space or a closing quote after it, is being typed.
  const typing =
    plain.length > 0 && /[\p{L}\p{N}]$/u.test(text) && !/["“”„]\s*$/.test(text);
  if (typing) {
    // Keep the typed word last, so it is the one matched as a start.
    const last = plain[plain.length - 1];
    const at = words.lastIndexOf(last);
    words.splice(at, 1);
    words.push(last);
  }
  return { words: [...new Set(words)], typing, phrases, without };
}

/* ---------- Excerpts ---------- */

/**
 * A piece of `text` around its first match, of about `room` letters, with
 * every matching word marked. `matches` says which folded words match.
 */
export function excerptOf(
  text: string,
  matches: (word: string) => boolean,
  room = 160,
): Excerpt {
  const words = wordsOf(text);
  const hits = words.filter((w) => matches(w.word));
  if (!text.trim()) return [];
  const first = hits[0];
  let start = 0;
  if (first && first.from > room / 3) {
    start = first.from - Math.floor(room / 3);
    // Start at a word.
    const next = text.slice(start).search(/[\s.,;:]\S/);
    if (next >= 0 && next < 20) start += next + 1;
    while (start < text.length && /\s/.test(text[start])) start++;
  }
  let end = Math.min(text.length, start + room);
  if (end < text.length) {
    const cut = text.slice(start, end).search(/\s\S*$/);
    if (cut > room / 2) end = start + cut;
  }
  const out: Excerpt = [];
  let at = start;
  for (const hit of hits) {
    if (hit.from < start || hit.to > end) continue;
    if (hit.from > at) out.push({ text: text.slice(at, hit.from) });
    out.push({ text: text.slice(hit.from, hit.to), hit: true });
    at = hit.to;
  }
  if (end > at) out.push({ text: text.slice(at, end) });
  if (start > 0) out.unshift({ text: "…" });
  if (end < text.length) out.push({ text: "…" });
  // One space between words, as on one line.
  return out
    .map((part) => ({ ...part, text: part.text.replace(/\s+/g, " ") }))
    .filter((part) => part.text);
}

/* ---------- Results ---------- */

/** Whether an entry passes the filters. */
export function passes(
  entry: SearchEntry,
  filters: SearchFilters | undefined,
): boolean {
  if (!filters) return true;
  if (filters.kind && entry.kind !== filters.kind) return false;
  if (filters.status && entry.status !== filters.status) return false;
  if (filters.tag && !entry.tags?.includes(filters.tag)) return false;
  if (filters.yearFrom !== undefined || filters.yearTo !== undefined) {
    const year = entry.year ?? null;
    if (year === null) return false;
    if (filters.yearFrom !== undefined && year < filters.yearFrom) return false;
    if (filters.yearTo !== undefined && year > filters.yearTo) return false;
  }
  return true;
}

/**
 * Matching entries, each with its score, as groups by item: the best item
 * first, its best places first. Every engine hands its matches to this, so
 * results look the same whichever engine found them.
 */
export interface SearchMatch {
  entry: SearchEntry;
  score: number;
  /** The excerpt, or how to cut it: only the places shown need one. */
  excerpt: Excerpt | (() => Excerpt);
}

export function groupResults(
  matches: SearchMatch[],
  scope: SearchScope | undefined,
  limit = 50,
): SearchResults {
  const byItem = new Map<string, SearchMatch[]>();
  for (const match of matches) {
    const list = byItem.get(match.entry.item) ?? [];
    list.push(match);
    byItem.set(match.entry.item, list);
  }
  const scopes: Partial<Record<SearchScope, number>> = {};
  const groups: Array<{
    group: Omit<SearchGroup, "hits">;
    score: number;
    shown: SearchMatch[];
  }> = [];
  for (const [item, list] of byItem) {
    for (const s of new Set(list.map((m) => m.entry.scope)))
      scopes[s] = (scopes[s] ?? 0) + 1;
    const shown = scope ? list.filter((m) => m.entry.scope === scope) : list;
    if (!shown.length) continue;
    shown.sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id));
    const best = shown[0];
    groups.push({
      group: {
        item,
        title: best.entry.title,
        meta: best.entry.meta ?? "",
        scope: best.entry.scope,
        ...(best.entry.kind ? { kind: best.entry.kind } : {}),
        count: shown.length,
      },
      // More places that match lift an item a little.
      score: best.score * (1 + Math.log10(shown.length) / 4),
      shown,
    });
  }
  groups.sort(
    (a, b) => b.score - a.score || a.group.title.localeCompare(b.group.title),
  );
  return {
    groups: groups.slice(0, limit).map(({ group, shown }) => ({
      ...group,
      hits: shown.slice(0, HITS_SHOWN).map((m) => ({
        entry: m.entry.id,
        place: m.entry.place,
        scope: m.entry.scope,
        excerpt: typeof m.excerpt === "function" ? m.excerpt() : m.excerpt,
      })),
    })),
    scopes,
    total: byItem.size,
  };
}
