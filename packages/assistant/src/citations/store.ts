/**
 * What a check found, kept on this device for each project: the person's
 * own, not shared with the project. A result stays for as long as its
 * citation's sentence, key and page stay the same (its id says so), and so
 * does “Mark as fine”.
 */

import type { CitationResult } from "./types";

export interface KeptCheck {
  /** When the last check ran, in milliseconds. */
  at: number;
  /** The results by citation id. */
  results: Record<string, CitationResult>;
  /** The citations the person marked as fine. */
  fine: string[];
}

const EMPTY: KeptCheck = { at: 0, results: {}, fine: [] };
/** Results kept for one project; the oldest go first. */
const MOST_RESULTS = 2000;

const keyOf = (project: string) => `scholarkit.citation-check.${project}`;

export function readKept(project: string): KeptCheck {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(keyOf(project)) ?? "null");
    if (typeof value !== "object" || value === null) return EMPTY;
    const data = value as Partial<KeptCheck>;
    return {
      at: typeof data.at === "number" ? data.at : 0,
      results:
        typeof data.results === "object" && data.results !== null ? data.results : {},
      fine: Array.isArray(data.fine)
        ? data.fine.filter((id): id is string => typeof id === "string")
        : [],
    };
  } catch {
    return EMPTY;
  }
}

export function writeKept(project: string, kept: KeptCheck): void {
  const ids = Object.keys(kept.results);
  const results =
    ids.length > MOST_RESULTS
      ? Object.fromEntries(
          ids.slice(ids.length - MOST_RESULTS).map((id) => [id, kept.results[id]]),
        )
      : kept.results;
  try {
    localStorage.setItem(
      keyOf(project),
      JSON.stringify({ ...kept, results, fine: kept.fine.slice(-MOST_RESULTS) }),
    );
  } catch {
    // Storage is full or off: the results last until the app closes.
  }
}
