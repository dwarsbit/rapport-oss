import type { ReactNode } from "react";

/** One setting: a label on the left, the control on the right. */
export interface RowDef {
  id: string;
  label: string;
  /** The explanation, behind the row's info button. */
  description?: ReactNode;
  /** A line that stays in view under the label: a state, a warning, where the text goes. */
  note?: ReactNode;
  /** Extra words the search finds the row by. */
  keywords?: string;
  /** A small pill after the label, such as "New". */
  badge?: string;
  /** The control; null for a row whose content goes below it. */
  control: ReactNode;
  /** Content under the row: a path, a second field, a status, the theme tiles. */
  after?: ReactNode;
  /** Left out of this build, such as a desktop setting in the browser. */
  hidden?: boolean;
}

/**
 * A titled card of rows. A card with `content` draws that instead of its rows, which then only
 * feed the search; a `bare` card's content draws its own cards, without a frame or title.
 */
export interface CardDef {
  title: string;
  /** What the card is for, behind the info button after its title. */
  description?: ReactNode;
  rows: RowDef[];
  content?: ReactNode;
  bare?: boolean;
  hidden?: boolean;
}

/** A page in the section list: its icon and its cards. */
export interface SectionDef {
  id: string;
  label: string;
  icon?: ReactNode;
  cards: CardDef[];
  /** One of the app's own sections, listed under the app's name after the shared ones. */
  own?: boolean;
  hidden?: boolean;
}

/**
 * The sections every app has, in the order every app lists them. An app leaves out the ones it
 * doesn't have; its own sections follow under its name.
 */
export const SHARED_SECTIONS = [
  "general",
  "appearance",
  "assistant",
  "sources",
  "account",
  "updates",
] as const;

export type SharedSection = (typeof SHARED_SECTIONS)[number];

/**
 * The sections to show: hidden sections, cards and rows left out, and sections left empty, the shared sections in their
 * shared order, then the app's own in the order the app gave them.
 */
export function visibleSections(sections: SectionDef[]): {
  shared: SectionDef[];
  own: SectionDef[];
} {
  const shown = sections
    .filter((section) => !section.hidden)
    .map((section) => ({
      ...section,
      cards: section.cards
        .filter((card) => !card.hidden)
        .map((card) => ({ ...card, rows: card.rows.filter((row) => !row.hidden) }))
        .filter((card) => card.content !== undefined || card.rows.length > 0),
    }))
    // A section with nothing left in this build, such as General in a browser with one language.
    .filter((section) => section.cards.length > 0);
  const rank = (id: string) => {
    const index = (SHARED_SECTIONS as readonly string[]).indexOf(id);
    return index === -1 ? SHARED_SECTIONS.length : index;
  };
  return {
    shared: shown
      .filter((section) => !section.own)
      .map((section, index) => ({ section, index }))
      .sort((a, b) => rank(a.section.id) - rank(b.section.id) || a.index - b.index)
      .map(({ section }) => section),
    own: shown.filter((section) => section.own),
  };
}

/**
 * How well the query matches the text, or null when it doesn't: every word of the query must
 * be in the text, so "dark mode" finds "Theme · light dark mode". A word that starts a word of
 * the text scores higher than one inside a word, and a match in the label (the start of the
 * text) higher than one further on.
 */
export function matchScore(query: string, target: string): number | null {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const text = target.toLowerCase();
  let score = 0;
  for (const word of words) {
    const starts = new RegExp(`(^|[^\\p{L}\\p{N}])${escape(word)}`, "u").exec(text);
    const at = starts ? starts.index + starts[1]!.length : text.indexOf(word);
    if (at === -1) return null;
    score += (starts ? 10 : 4) - Math.min(at, 200) * 0.02;
  }
  return score;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface SearchHit {
  section: SectionDef;
  rows: RowDef[];
}

/**
 * The rows that match the query, by label, explanation and keywords, grouped by section in the
 * order of the list. A section's best match decides nothing: the list order stays, so the
 * results read like the sections they come from.
 */
export function searchSections(sections: SectionDef[], query: string): SearchHit[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const hits: SearchHit[] = [];
  for (const section of sections) {
    const scored = section.cards
      .flatMap((card) => card.rows)
      .map((row) => ({
        row,
        score: matchScore(
          trimmed,
          `${row.label} ${section.label} ${typeof row.description === "string" ? row.description : ""} ${typeof row.note === "string" ? row.note : ""} ${row.keywords ?? ""}`,
        ),
      }))
      .filter((hit): hit is { row: RowDef; score: number } => hit.score !== null)
      .sort((a, b) => b.score - a.score);
    if (scored.length > 0) hits.push({ section, rows: scored.map((hit) => hit.row) });
  }
  return hits;
}
