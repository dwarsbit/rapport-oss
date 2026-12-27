/**
 * What the reference check knows, kept on this device for each project: the
 * person's own, not shared with the project. The notices are kept so that a
 * retracted paper is marked at once when the project opens, also offline.
 */

import type { FoundVersion, PaperNotice } from "./types";

export interface KeptReferences {
  /** When the server was last asked for notices, in milliseconds. */
  noticesAt: number;
  /** The DOIs and PubMed IDs it was asked about. */
  asked: string[];
  notices: PaperNotice[];
  /** Notices the person knows about, and proposals they turned down. */
  known: string[];
  /** What was found and when, by what was asked; null for nothing. */
  found: Record<string, { at: number; work: FoundVersion | null }>;
}

export const NOTHING_KEPT: KeptReferences = {
  noticesAt: 0,
  asked: [],
  notices: [],
  known: [],
  found: {},
};
/** Entries kept of each kind for one project; the oldest go first. */
const MOST = 5000;

const keyOf = (project: string) => `scholarkit.reference-check.${project}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];

export function readKeptReferences(project: string): KeptReferences {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(keyOf(project)) ?? "null");
    if (!isRecord(data)) return NOTHING_KEPT;
    return {
      noticesAt: typeof data.noticesAt === "number" ? data.noticesAt : 0,
      asked: strings(data.asked),
      notices: Array.isArray(data.notices)
        ? data.notices.filter(
            (notice): notice is PaperNotice =>
              isRecord(notice) &&
              typeof notice.key === "string" &&
              (notice.kind === "retracted" || notice.kind === "concern") &&
              typeof notice.date === "string" &&
              typeof notice.notice === "string" &&
              Array.isArray(notice.reasons),
          )
        : [],
      known: strings(data.known),
      found: isRecord(data.found)
        ? Object.fromEntries(
            Object.entries(data.found).filter(
              (entry): entry is [string, KeptReferences["found"][string]] =>
                isRecord(entry[1]) &&
                typeof entry[1].at === "number" &&
                (entry[1].work === null || isRecord(entry[1].work)),
            ),
          )
        : {},
    };
  } catch {
    return NOTHING_KEPT;
  }
}

export function writeKeptReferences(project: string, kept: KeptReferences): void {
  const found = Object.entries(kept.found);
  try {
    localStorage.setItem(
      keyOf(project),
      JSON.stringify({
        ...kept,
        known: kept.known.slice(-MOST),
        found:
          found.length > MOST ? Object.fromEntries(found.slice(-MOST)) : kept.found,
      }),
    );
  } catch {
    // Storage is full or off: what was found lasts until the app closes.
  }
}
