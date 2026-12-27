/**
 * The citation check, as the apps and the panel share it. The server's side
 * is POST /api/binders/citations/check (`citationCheckRequest` in
 * @scholarkit/contracts), which the apps' public repositories don't have, so
 * its shapes are written out here.
 */

/** A citation as it stands in a text, before anyone knows what it cites. */
export interface FoundCitation {
  /** Which citation of the text it is, from 0. */
  index: number;
  /** As written: `[@mill1859, p. 31]`, `\parencite[31]{mill1859}`. */
  raw: string;
  /** How many citations written the same come before it in the text. */
  nth: number;
  /** Where it is in the text, and on which line, from 1. */
  from: number;
  to: number;
  line: number;
  /** The works it names, each with what follows the key: "p. 31". */
  items: { key: string; locator: string }[];
  /** The sentence it backs, as plain text, and the one before it. */
  sentence: string;
  before: string;
  /** The quotes in the sentence, without their quotation marks. */
  quotes: string[];
}

/** How the server finds the cited work: its Binder item, or the work's details. */
export interface CitedSource {
  binder?: string;
  item?: string;
  path?: string;
  work?: { doi?: string; title?: string; year?: string; author?: string };
}

/** One cited work of one citation: what the check works on. */
export interface Cited {
  /** Its name for as long as its sentence, key and page stay the same. */
  id: string;
  /** The page or file it is in, and the citation there. */
  file: string;
  found: FoundCitation;
  /** Which of the citation's works this is. */
  item: number;
  key: string;
  /** As the reader sees it: "Mill 1859, p. 31". */
  label: string;
  page?: number;
  pageTo?: number;
  /** Null when the text has no reference for the key. */
  source: CitedSource | null;
}

export interface Passage {
  /** Its number in the source, from 1. */
  n: number;
  /** The page of a PDF or the chapter of an EPUB; null in a web page. */
  page: number | null;
  text: string;
}

export interface ComparedWord {
  text: string;
  same: boolean;
}

export type SourceState =
  | "found"
  | "not_in_binder"
  | "no_file"
  | "no_text"
  | "locked"
  | "broken"
  | "too_large"
  | "unavailable";

/** The cited item in its binder. */
export interface CheckedSource {
  state: SourceState;
  binder?: string;
  binderName?: string;
  item?: string;
  path?: string;
  title?: string;
  unit?: "page" | "chapter" | null;
}

export interface CheckedQuote {
  quote: string;
  found: "exact" | "close" | "none";
  passage: Passage | null;
  /** With a cited page: whether the quote is on it. */
  onPage: boolean | null;
  quoteWords?: ComparedWord[];
  sourceWords?: ComparedWord[];
}

export interface Elsewhere {
  binder: string;
  item: string;
  path: string;
  title: string;
  page: number | null;
  text: string;
}

export interface CheckRequest {
  citations: Array<
    CitedSource & {
      id: string;
      sentence: string;
      quotes: string[];
      page?: number;
      pageTo?: number;
      passages: boolean;
    }
  >;
  meaning: boolean;
}

export interface CheckAnswer {
  id: string;
  source: CheckedSource;
  quotes: CheckedQuote[];
  passages?: Passage[];
  refused?: "team_policy";
  /** What the binder's team allows for AI, where that isn't every model. */
  ai?: "own" | "local";
  elsewhere?: Elsewhere;
}

export interface CheckResponse {
  citations: CheckAnswer[];
  meaning: "used" | "not_asked" | "plus_needed" | "used_up" | "unavailable";
}

/** What a citation gets. */
export type Verdict =
  "word" | "differs" | "supported" | "partly" | "not_found" | "otherwise" | "cant";

/** Why a citation can't be checked. */
export type CantReason =
  | "no_reference"
  | Exclude<SourceState, "found">
  /** The binder's team has turned AI off, or doesn't allow the model used here. */
  | "team_policy"
  | "team_model"
  | "failed";

export interface CitationResult {
  id: string;
  kind: "quote" | "paraphrase";
  verdict: Verdict;
  cant?: CantReason;
  source?: CheckedSource;
  quotes: CheckedQuote[];
  /** The assistant's reason, for a paraphrase. */
  reason?: string;
  /** The passage the verdict rests on, and the words in it that carry it. */
  passage?: Passage | null;
  evidence?: string;
  /** The passages the sentence was compared with. */
  passages?: Passage[];
  elsewhere?: Elsewhere;
}

/** Whether a result needs a look, is fine, or couldn't be checked. */
export type Group = "look" | "fine" | "cant";

export const groupOf = (result: Pick<CitationResult, "verdict">): Group =>
  result.verdict === "cant"
    ? "cant"
    : result.verdict === "word" || result.verdict === "supported"
      ? "fine"
      : "look";
