import {
  excerptOf,
  groupResults,
  NO_RESULTS,
  parseQuery,
  passes,
  stem,
  termsOf,
  typosAllowed,
  withinEdits,
  type SearchEngine,
  type SearchEntry,
  type SearchMatch,
  type SearchQuery,
  type SearchResults,
} from "./engine.js";

/**
 * The search engine kept in memory: an index of words by entry, with BM25
 * ranking. It answers while the desktop or server index isn't there yet,
 * and in the demo. It keeps the rules in `engine.ts` in `@scholarkit/search`.
 */

interface Indexed {
  entry: SearchEntry;
  /** Each word, with its count; words of the title and byline count three times. */
  terms: Map<string, number>;
  length: number;
}

/** How much a title or byline word counts against a word of the text. */
const TITLE_WEIGHT = 3;
/** How much each kind of match counts against the word itself. */
const WEIGHT = { exact: 1, stem: 0.9, start: 0.8, typo: 0.6 };
/** The most words a typed start or a typo stands for. */
const MOST_VARIANTS = 64;

/** Whether an entry is as it was indexed: its text compared as it is, the rest as JSON. */
export const sameEntry = (a: SearchEntry, b: SearchEntry) =>
  a.text === b.text &&
  a.title === b.title &&
  a.byline === b.byline &&
  a.meta === b.meta &&
  a.item === b.item &&
  a.scope === b.scope &&
  a.kind === b.kind &&
  a.status === b.status &&
  a.year === b.year &&
  JSON.stringify([a.tags, a.place]) === JSON.stringify([b.tags, b.place]);

/** A moment for the page to draw while a big index is being built. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export class MemorySearch implements SearchEngine {
  private readonly entries = new Map<string, Indexed>();
  private readonly postings = new Map<string, Set<string>>();
  private readonly byStem = new Map<string, Set<string>>();
  private totalLength = 0;
  private version = 0;

  /** How many entries are indexed. */
  get size() {
    return this.entries.size;
  }

  /**
   * Makes the index hold exactly these entries: adds the new and changed
   * ones and drops the rest. Gives way to the page now and then; a later
   * call takes over from one still running.
   */
  async set(entries: SearchEntry[]): Promise<void> {
    const version = ++this.version;
    const wanted = new Map(entries.map((entry) => [entry.id, entry]));
    for (const id of [...this.entries.keys()]) if (!wanted.has(id)) this.remove(id);
    let done = 0;
    for (const entry of entries) {
      const had = this.entries.get(entry.id);
      if (had && sameEntry(had.entry, entry)) continue;
      this.remove(entry.id);
      this.add(entry);
      done += entry.text.length + 200;
      if (done > 200_000) {
        done = 0;
        await pause();
        if (version !== this.version) return;
      }
    }
  }

  private add(entry: SearchEntry) {
    const terms = new Map<string, number>();
    const count = (text: string, weight: number) => {
      for (const word of termsOf(text))
        terms.set(word, (terms.get(word) ?? 0) + weight);
    };
    count(entry.title, TITLE_WEIGHT);
    count(entry.byline, TITLE_WEIGHT);
    count(entry.text, 1);
    let length = 0;
    for (const [term, n] of terms) {
      length += n;
      let ids = this.postings.get(term);
      if (!ids) {
        ids = new Set();
        this.postings.set(term, ids);
        const s = stem(term);
        const same = this.byStem.get(s) ?? new Set();
        same.add(term);
        this.byStem.set(s, same);
      }
      ids.add(entry.id);
    }
    this.entries.set(entry.id, { entry, terms, length });
    this.totalLength += length;
  }

  private remove(id: string) {
    const had = this.entries.get(id);
    if (!had) return;
    for (const term of had.terms.keys()) {
      const ids = this.postings.get(term);
      if (!ids) continue;
      ids.delete(id);
      if (!ids.size) {
        this.postings.delete(term);
        const s = stem(term);
        const same = this.byStem.get(s);
        same?.delete(term);
        if (same && !same.size) this.byStem.delete(s);
      }
    }
    this.totalLength -= had.length;
    this.entries.delete(id);
  }

  /** The indexed words a query word stands for, each with how much it counts. */
  private variants(word: string, typing: boolean): Map<string, number> {
    const found = new Map<string, number>();
    const add = (term: string, weight: number) => {
      if ((found.get(term) ?? 0) < weight) found.set(term, weight);
    };
    if (this.postings.has(word)) add(word, WEIGHT.exact);
    for (const term of this.byStem.get(stem(word)) ?? []) add(term, WEIGHT.stem);
    const typos = typosAllowed(word);
    if (typing || typos) {
      const starts: string[] = [];
      const near: string[] = [];
      for (const term of this.postings.keys()) {
        if (typing && term.length > word.length && term.startsWith(word))
          starts.push(term);
        else if (typos && withinEdits(term, word, typos)) near.push(term);
        // A typo in the part typed so far: “studn” for “studnets”.
        else if (
          typing &&
          typos &&
          term.length > word.length &&
          withinEdits(term.slice(0, word.length), word, typos)
        )
          near.push(term);
      }
      const common = (a: string, b: string) =>
        (this.postings.get(b)?.size ?? 0) - (this.postings.get(a)?.size ?? 0);
      for (const term of starts.sort(common).slice(0, MOST_VARIANTS))
        add(term, WEIGHT.start);
      for (const term of near.sort(common).slice(0, MOST_VARIANTS))
        add(term, WEIGHT.typo);
    }
    return found;
  }

  /** How many entries a clause's words are in, counted with repeats: to start from the rarest. */
  private sizeOf(clause: Map<string, number>): number {
    let size = 0;
    for (const term of clause.keys()) size += this.postings.get(term)?.size ?? 0;
    return size;
  }

  search(query: SearchQuery): Promise<SearchResults> {
    return Promise.resolve(this.searchNow(query));
  }

  /** The same as `search`, answered at once. */
  searchNow(query: SearchQuery): SearchResults {
    const parsed = parseQuery(query.text);
    if (!parsed.words.length || !this.entries.size) return NO_RESULTS;
    const last = parsed.words.length - 1;
    const clauses = parsed.words.map((word, at) =>
      this.variants(word, parsed.typing && at === last),
    );
    if (clauses.some((clause) => !clause.size)) return NO_RESULTS;

    // The entries every clause matches, starting from the rarest.
    const order = [...clauses].sort((a, b) => this.sizeOf(a) - this.sizeOf(b));
    let candidates: Set<string> | null = null;
    for (const clause of order) {
      const ids = new Set<string>();
      for (const term of clause.keys())
        for (const id of this.postings.get(term) ?? [])
          if (!candidates || candidates.has(id)) ids.add(id);
      candidates = ids;
      if (!candidates.size) return NO_RESULTS;
    }

    const without = new Set(
      parsed.without.flatMap((word) => [word, ...(this.byStem.get(stem(word)) ?? [])]),
    );
    const count = this.entries.size;
    const average = this.totalLength / count;
    const idfOf = (term: string) => {
      const df = this.postings.get(term)?.size ?? 1;
      return Math.log(1 + (count - df + 0.5) / (df + 0.5));
    };
    // The weight of each query word itself, or of its forms when it isn't indexed as typed.
    const ceilings = clauses.map((clause) => {
      const own = [...clause]
        .filter(([, weight]) => weight >= WEIGHT.stem)
        .map(([term]) => idfOf(term));
      return own.length ? Math.max(...own) : Infinity;
    });
    const k1 = 1.2;
    const b = 0.75;
    const matches: SearchMatch[] = [];
    for (const id of candidates ?? []) {
      const indexed = this.entries.get(id);
      if (!indexed || !passes(indexed.entry, query.filters)) continue;
      if ([...without].some((word) => indexed.terms.has(word))) continue;
      if (parsed.phrases.length) {
        const flat = ` ${[indexed.entry.title, indexed.entry.byline, indexed.entry.text]
          .map((text) => termsOf(text).join(" "))
          .join(" | ")} `;
        if (!parsed.phrases.every((phrase) => flat.includes(` ${phrase.join(" ")} `)))
          continue;
      }
      let score = 0;
      const matched = new Set<string>();
      for (const [at, clause] of clauses.entries()) {
        let best = 0;
        for (const [term, weight] of clause) {
          const tf = indexed.terms.get(term);
          if (!tf) continue;
          matched.add(term);
          // A rare word that only looks like the one asked for counts no more than that word.
          const idf = Math.min(idfOf(term), ceilings[at]);
          const value =
            (weight * idf * tf * (k1 + 1)) /
            (tf + k1 * (1 - b + (b * indexed.length) / (average || 1)));
          best = Math.max(best, value);
        }
        score += best;
      }
      const { entry } = indexed;
      matches.push({
        entry,
        score,
        excerpt: () =>
          excerptOf(entry.text || entry.title, (word) => matched.has(word)),
      });
    }
    return groupResults(matches, query.scope, query.limit);
  }
}
