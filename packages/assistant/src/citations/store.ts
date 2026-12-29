/**
 * What a check found, kept on this device for each project: the person's
 * own, not shared with the project. A result stays for as long as its
 * citation's sentence, key and page stay the same (its id says so), and so
 * does “Mark as fine”.
 */

import { useSyncExternalStore } from "react";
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

/** What was read last, by project: the same object for as long as the storage is the same. */
const read = new Map<string, { raw: string | null; kept: KeptCheck }>();
const listeners = new Set<() => void>();

const stored = (project: string) => {
  try {
    return localStorage.getItem(keyOf(project));
  } catch {
    return null;
  }
};

export function readKept(project: string): KeptCheck {
  const raw = stored(project);
  const last = read.get(project);
  if (last?.raw === raw) return last.kept;
  const kept = parse(raw);
  read.set(project, { raw, kept });
  return kept;
}

function parse(raw: string | null): KeptCheck {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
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
          ids.slice(ids.length - MOST_RESULTS).map((id) => [id, kept.results[id]!]),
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
  read.set(project, { raw: stored(project), kept });
  for (const listener of listeners) listener();
}

/** Puts results in what is kept; a citation's old one goes. */
export function keepResults(project: string, results: readonly CitationResult[]): void {
  if (!results.length) return;
  const kept = readKept(project);
  writeKept(project, {
    ...kept,
    at: Date.now(),
    results: { ...kept.results, ...Object.fromEntries(results.map((r) => [r.id, r])) },
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** What is kept for a project, also when a check adds to it while its panel was closed. */
export const useKept = (project: string): KeptCheck =>
  useSyncExternalStore(
    subscribe,
    () => readKept(project),
    () => EMPTY,
  );
