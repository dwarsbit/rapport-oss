import { MemorySearch } from "./memory.js";
import type {
  MeaningResults,
  SearchEngine,
  SearchEntry,
  SearchQuery,
  SearchResults,
} from "./engine.js";

/** How long after the server failed it is asked again, in ms. */
const RETRY_MS = 60_000;

/**
 * A search engine that asks the server's index (Binder in the browser:
 * GET /api/binders/:id/search). The server groups the results as every
 * engine does; the app's own title and line under it win for the items it
 * knows, in its language. While the server doesn't answer, the memory
 * engine searches the entries the app has, and the server is asked again a
 * minute later.
 */
export class ServerSearch implements SearchEngine {
  private entries: SearchEntry[] = [];
  private known = new Map<string, { title: string; meta?: string }>();
  private fallback: MemorySearch | null = null;
  private failedAt = 0;
  private meaningOff = false;

  constructor(
    private readonly ask: (query: SearchQuery) => Promise<SearchResults>,
    private readonly now: () => number = Date.now,
    /** GET /api/binders/:id/search?meaning=1, where the app can ask it. */
    private readonly askMeaning?: (query: SearchQuery) => Promise<MeaningResults>,
  ) {}

  /** Whether the memory engine answers, because the server didn't. */
  get failed() {
    return this.fallback !== null && this.now() - this.failedAt < RETRY_MS;
  }

  /** The entries the app has: for its own labels, and for when the server is away. */
  async set(entries: SearchEntry[]): Promise<void> {
    this.entries = entries;
    this.known = new Map(
      entries.map((entry) => [
        entry.item,
        { title: entry.title, ...(entry.meta ? { meta: entry.meta } : {}) },
      ]),
    );
    if (this.fallback) await this.fallback.set(entries);
  }

  /** The app's own title and line under it, for the items it knows. */
  private labelled<T extends SearchResults>(results: T): T {
    return {
      ...results,
      groups: results.groups.map((group) => ({
        ...group,
        ...this.known.get(group.item),
      })),
    };
  }

  /**
   * The passages closest in meaning, from the server. Null without Plus or
   * Pro or where the server can't (for the rest of the session), and when
   * the assistant's use is used up or the server is busy (until next time).
   */
  async searchMeaning(query: SearchQuery): Promise<MeaningResults | null> {
    if (!this.askMeaning || this.meaningOff) return null;
    try {
      return this.labelled(await this.askMeaning(query));
    } catch (error) {
      const status = (error as { status?: unknown }).status;
      // 403 plus_needed and 503 meaning_unavailable don't change by asking again.
      if (status === 403 || status === 503) this.meaningOff = true;
      else if (status !== 429) console.error(error);
      return null;
    }
  }

  async search(query: SearchQuery): Promise<SearchResults> {
    if (!this.failed) {
      try {
        return this.labelled(await this.ask(query));
      } catch (error) {
        console.error(error);
        this.failedAt = this.now();
      }
    }
    if (!this.fallback) {
      this.fallback = new MemorySearch();
      await this.fallback.set(this.entries);
    }
    return this.fallback.search(query);
  }
}
