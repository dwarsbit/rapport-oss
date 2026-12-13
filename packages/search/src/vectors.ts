import type {
  MeaningResults,
  SearchEntry,
  SearchQuery,
  SearchResults,
} from "./engine.js";
import {
  MEANING_MIN_SCORE,
  meaningResults,
  passagesOf,
  type MeaningMatch,
} from "./meaning.js";

/**
 * Search by meaning in the desktop apps: the passages' vectors in a file
 * next to the binder's index (`vectors.rs` in `@scholarkit/search-index`),
 * searched on the computer. The vectors come from our server: for a binder
 * that syncs with the account, the ones the server made for it
 * (GET /api/binders/:id/vectors); for a binder only on this computer, made
 * for its passages (POST /api/embed). Either way they count toward the
 * assistant's use once, and again only for passages that change.
 */

/** The vectors file, as the desktop app reaches it. */
export interface VectorBackend {
  /** The model the file's vectors are of, and each passage's hash. */
  held(): Promise<{ model: string; hashes: Record<string, string> }>;
  /** Writes `passages` in place of any with the same key, and takes out `removed`. */
  update(
    model: string,
    passages: Array<{ key: string; hash: string; vector: number[] }>,
    removed: string[],
  ): Promise<void>;
  /** The passages closest to `vector`, scored as Meilisearch scores them: (1 + cosine) / 2. */
  query(
    vector: number[],
    limit: number,
    minScore: number,
  ): Promise<Array<{ key: string; score: number }>>;
}

/** Where the vectors come from: our server. */
export interface VectorSource {
  /** Vectors for texts, the query's among them: POST /api/embed. */
  embed(texts: string[]): Promise<{ model: string; vectors: number[][] }>;
  /** The vectors the server made for the binder: for a binder in the account. */
  vectors?(
    offset: number,
    limit: number,
  ): Promise<{
    model: string;
    passages: Array<{ passage: string; hash: string; vector: number[] }>;
    total: number;
  }>;
}

/** How many texts go to /api/embed at once, as the server takes them. */
const EMBED_BATCH = 64;
/** How many vectors a page from the server has. */
const PAGE = 200;
/** How many passages a search looks at, before they're grouped per item. */
const MOST_PASSAGES = 200;
/** How long before the vectors are brought up to date again while the server is still making them. */
const AGAIN_MS = 30_000;

/** The status of a refusal from the server, if it has one. */
const statusOf = (error: unknown) =>
  (error as { status?: unknown } | null)?.status as number | undefined;

interface Kept {
  entry: SearchEntry;
  text: string;
  hash: string;
}

/**
 * Search by meaning on the vectors file. Nothing is sent before the first
 * search by meaning in a session; from then on, the vectors follow the
 * binder's changes. Without Plus or Pro, or where the server can't, it
 * stops for the session.
 */
export class VectorMeaning {
  private entries = new Map<string, SearchEntry>();
  private passages = new Map<string, Kept>();
  /** Whether someone searched by meaning in this session: only then are vectors made. */
  private started = false;
  private off = false;
  private filling: Promise<void> | null = null;
  private again = false;
  private filledAt = -Infinity;
  /** How many vectors the file holds; unknown until it is asked. */
  private count: number | null = null;

  constructor(
    private readonly backend: VectorBackend,
    private readonly source: VectorSource,
    private readonly now: () => number = Date.now,
  ) {}

  /** The binder's entries now: their passages are what is searched. */
  set(entries: SearchEntry[]) {
    this.entries = new Map(entries.map((entry) => [entry.id, entry]));
    this.passages = new Map(
      entries.flatMap((entry) =>
        passagesOf(entry).map(
          (passage) =>
            [passage.key, { entry, text: passage.text, hash: passage.hash }] as const,
        ),
      ),
    );
    if (this.started) this.fill();
  }

  /** Brings the vectors up to date, one run at a time. Resolves when this run ends. */
  fill(): Promise<void> {
    if (this.off) return Promise.resolve();
    if (this.filling) {
      this.again = true;
      return this.filling;
    }
    this.filledAt = this.now();
    this.filling = (this.source.vectors ? this.fromServer() : this.fromHere())
      .catch((error: unknown) => {
        const status = statusOf(error);
        if (status === 403 || status === 503) this.off = true;
        else if (status !== 429) console.error(error);
      })
      .finally(() => {
        this.filling = null;
        if (this.again) {
          this.again = false;
          void this.fill();
        }
      });
    return this.filling;
  }

  /** A binder in the account: the vectors the server made for it, page by page. */
  private async fromServer() {
    const held = await this.backend.held();
    let model = held.model;
    const hashes = new Map(Object.entries(held.hashes));
    const seen = new Set<string>();
    for (let offset = 0; ; offset += PAGE) {
      const page = await this.source.vectors!(offset, PAGE);
      if (page.model !== model) {
        model = page.model;
        hashes.clear();
      }
      const put = page.passages
        .filter((found) => {
          seen.add(found.passage);
          return hashes.get(found.passage) !== found.hash;
        })
        .map((found) => ({
          key: found.passage,
          hash: found.hash,
          vector: found.vector,
        }));
      if (put.length) await this.backend.update(model, put, []);
      for (const passage of put) hashes.set(passage.key, passage.hash);
      if (offset + PAGE >= page.total || !page.passages.length) break;
    }
    const removed = [...hashes.keys()].filter((key) => !seen.has(key));
    if (removed.length) await this.backend.update(model, [], removed);
    this.count = seen.size;
  }

  /** A binder only on this computer: vectors for the passages that changed. */
  private async fromHere() {
    const held = await this.backend.held();
    let model = held.model;
    const hashes = new Map(Object.entries(held.hashes));
    const removed = [...hashes.keys()].filter((key) => !this.passages.has(key));
    if (removed.length) {
      await this.backend.update(model, [], removed);
      for (const key of removed) hashes.delete(key);
    }
    const needed = [...this.passages].filter(
      ([key, kept]) => hashes.get(key) !== `${model}:${kept.hash}`,
    );
    this.count = hashes.size;
    for (let at = 0; at < needed.length; at += EMBED_BATCH) {
      const batch = needed.slice(at, at + EMBED_BATCH);
      const made = await this.source.embed(batch.map(([, kept]) => kept.text));
      if (made.model !== model) {
        // Another model: what was held doesn't compare with these. The next run makes the rest.
        model = made.model;
        hashes.clear();
        this.again = true;
      }
      const put = batch.flatMap(([key, kept], n) => {
        const vector = made.vectors[n];
        return vector ? [{ key, hash: `${model}:${kept.hash}`, vector }] : [];
      });
      await this.backend.update(model, put, []);
      for (const passage of put) hashes.set(passage.key, passage.hash);
      this.count = hashes.size;
    }
  }

  /** The passages closest in meaning to the query, from the vectors held so far. */
  async searchMeaning(query: SearchQuery): Promise<MeaningResults | null> {
    if (this.off || !query.text.trim()) return null;
    if (!this.started || (this.count === 0 && this.now() - this.filledAt > AGAIN_MS)) {
      this.started = true;
      void this.fill();
    }
    let vector: number[] | undefined;
    try {
      [vector] = (await this.source.embed([query.text])).vectors;
    } catch (error) {
      const status = statusOf(error);
      if (status === 403 || status === 503) this.off = true;
      else if (status !== 429) console.error(error);
      return null;
    }
    if (!vector) return null;
    const close = await this.backend.query(vector, MOST_PASSAGES, MEANING_MIN_SCORE);
    const matches: MeaningMatch[] = close.flatMap(({ key, score }) => {
      const kept = this.passages.get(key);
      if (kept) return [{ entry: kept.entry, text: kept.text, score }];
      // A passage the server cut differently: the start of its entry stands in.
      const entry = this.entries.get(key.slice(0, key.lastIndexOf("~")));
      return entry ? [{ entry, text: `${entry.title}\n${entry.text}`, score }] : [];
    });
    const results: SearchResults = meaningResults(
      matches,
      query.scope,
      query.filters,
      query.limit,
    );
    return { ...results, ready: close.length > 0 || (this.count ?? 0) > 0 };
  }
}
