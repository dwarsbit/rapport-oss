import {
  groupResults,
  passes,
  type SearchEntry,
  type SearchFilters,
  type SearchGroup,
  type SearchMatch,
  type SearchResults,
  type SearchScope,
} from "./engine.js";
import { hashOf } from "./indexed.js";

/**
 * Search by meaning: each entry's text in passages of about 200 words, each
 * passage with a vector from an embedding model (mistral-embed on our
 * server), so a query finds the passages closest to it in meaning, also
 * where they share none of its words. Every engine that searches by meaning
 * (the server's Meilisearch, the desktop apps' vector file) makes the same
 * passages with `passagesOf` and groups what it found with `meaningResults`.
 * The dialog blends those with the word results with `blendResults`.
 */

/**
 * How close a passage must be to count, as Meilisearch scores it: (1 + cosine) / 2. The
 * server's `MEANING_MIN_SCORE` starts at the same.
 */
export const MEANING_MIN_SCORE = 0.86;

/** About how many words a passage has. */
export const PASSAGE_WORDS = 200;
/** The most passages an entry gives: a very long chapter is read in its first part. */
const MOST_PASSAGES = 60;
/** How many letters of a passage a result shows. */
const EXCERPT_LETTERS = 160;

/** A passage of an entry, as it is embedded. */
export interface Passage {
  /** Unique in the binder: the entry's id, `~`, and the passage's number from 0. */
  key: string;
  /** The entry's id. */
  entry: string;
  /** The text embedded: the item's title on the first line, then the passage. */
  text: string;
  /** A hash of `text`: a passage with the same hash needs no new vector. */
  hash: string;
}

/** Entries that are searched by meaning: everything but an item's details line. */
export const meaningEntry = (entry: SearchEntry) =>
  entry.place.kind !== "details" && entry.text.trim().length > 0;

/** An entry's passages: its text cut into pieces of about `PASSAGE_WORDS` words, at sentences. */
export function passagesOf(entry: SearchEntry): Passage[] {
  if (!meaningEntry(entry)) return [];
  const sentences = entry.text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?…])\s+(?=\S)/u);
  const pieces: string[] = [];
  let current: string[] = [];
  let words = 0;
  for (const sentence of sentences) {
    const count = sentence.split(" ").length;
    if (words > 0 && words + count > PASSAGE_WORDS) {
      pieces.push(current.join(" "));
      current = [];
      words = 0;
    }
    // A sentence longer than a passage is cut at a word.
    if (count > PASSAGE_WORDS) {
      const all = sentence.split(" ");
      for (let at = 0; at < all.length; at += PASSAGE_WORDS)
        pieces.push(all.slice(at, at + PASSAGE_WORDS).join(" "));
      continue;
    }
    current.push(sentence);
    words += count;
  }
  if (current.length) pieces.push(current.join(" "));
  return pieces.slice(0, MOST_PASSAGES).map((piece, n) => {
    const text = `${entry.title}\n${piece}`;
    return {
      key: `${entry.id}~${n}`,
      entry: entry.id,
      text,
      hash: hashOf({ ...entry, text, item: "", byline: "", tags: [], year: null }),
    };
  });
}

/** A passage's text without the title line it was embedded with. */
export const passageBody = (text: string) => text.slice(text.indexOf("\n") + 1);

/** A passage found by meaning, with its entry and how close it is, from 0 to 1. */
export interface MeaningMatch {
  entry: SearchEntry;
  /** The passage's text, as embedded. */
  text: string;
  score: number;
}

/** The start of a passage, as one line, cut at a word. */
function excerptOfPassage(text: string) {
  const body = passageBody(text).replace(/\s+/g, " ").trim();
  if (body.length <= EXCERPT_LETTERS) return [{ text: body }];
  const cut = body.slice(0, EXCERPT_LETTERS).replace(/\s+\S*$/, "");
  return [{ text: `${cut}…` }];
}

/**
 * Passages found by meaning, grouped per item as every engine groups its
 * results, each group marked `meaning`. The passages of one entry count once,
 * with the best of them.
 */
export function meaningResults(
  matches: MeaningMatch[],
  scope: SearchScope | undefined,
  filters: SearchFilters | undefined,
  limit = 50,
): SearchResults {
  const best = new Map<string, MeaningMatch>();
  for (const match of matches) {
    if (!passes(match.entry, filters)) continue;
    const had = best.get(match.entry.id);
    if (!had || match.score > had.score) best.set(match.entry.id, match);
  }
  const found: SearchMatch[] = [...best.values()].map((match) => ({
    entry: match.entry,
    score: match.score,
    excerpt: excerptOfPassage(match.text),
  }));
  const results = groupResults(found, scope, limit);
  return {
    ...results,
    groups: results.groups.map((group) => ({ ...group, meaning: true })),
  };
}

/** How much a place in a list counts in `blendResults`: reciprocal rank fusion. */
const FUSION = 20;

/**
 * Word results and meaning results as one list. An item the words found
 * keeps its word result; the others come in by rank. `keep` is the item
 * selected in the dialog: it stays where it was in the word results, so
 * the list doesn't move under the arrow keys. The counts are the words'
 * plus the items only meaning found.
 */
export function blendResults(
  words: SearchResults,
  meaning: SearchResults,
  keep?: string,
): SearchResults {
  const byWords = new Set(words.groups.map((group) => group.item));
  // Each list's places count alike; on a tie the words' result comes first (the sort keeps order).
  const ranked: Array<{ group: SearchGroup; score: number }> = [
    ...words.groups.map((group, at) => ({ group, score: 1 / (FUSION + at) })),
    ...meaning.groups.flatMap((group, at) =>
      byWords.has(group.item) ? [] : [{ group, score: 1 / (FUSION + at) }],
    ),
  ];
  const extra = ranked.slice(words.groups.length).map((entry) => entry.group);
  if (!extra.length) return words;
  ranked.sort((a, b) => b.score - a.score);
  const groups = ranked.map((entry) => entry.group);
  const kept = keep ? words.groups.findIndex((group) => group.item === keep) : -1;
  if (kept >= 0) {
    const now = groups.findIndex((group) => group.item === keep);
    const [moved] = groups.splice(now, 1);
    groups.splice(kept, 0, moved);
  }
  const scopes = { ...words.scopes };
  for (const group of extra) scopes[group.scope] = (scopes[group.scope] ?? 0) + 1;
  return { groups, scopes, total: words.total + extra.length };
}
