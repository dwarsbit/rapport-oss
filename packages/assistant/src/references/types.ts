/**
 * The reference check, as the apps share it: is a source still sound (not
 * retracted), and is its reference complete (a DOI, the published version of
 * a preprint)? The server's side is POST /api/lookup/notices and POST
 * /api/lookup/references (`noticesRequest` and `referencesRequest` in
 * @scholarkit/contracts), which the apps' public repositories don't have, so
 * its shapes are written out here.
 */

/** A retraction or an expression of concern, from Retraction Watch's database. */
export interface PaperNotice {
  /** `doi:10.1073/pnas.1209746109` or `pmid:22927408`. */
  key: string;
  kind: "retracted" | "concern";
  /** The day of the notice, `YYYY-MM-DD`; empty when unknown. */
  date: string;
  /** In Retraction Watch's words, in English. */
  reasons: string[];
  /** Where the notice can be read; empty when it has no address. */
  notice: string;
}

/** A work in a binder or a reference list, as the check reads it. */
export interface CheckedWork {
  /** The app's name for it: an item's path, a reference's key. */
  id: string;
  title: string;
  /** Who wrote it, when and where it appeared, as the app says it below a title. */
  about: string;
  /** What a text calls it, where there is little room: "Shu 2012", or its BibTeX key. */
  label?: string;
  /** The first author's family name, or an organization's name. */
  author: string;
  year: string;
  container: string;
  doi: string;
  arxiv: string;
  pmid: string;
  /** What it is; empty for what never has a DOI, such as a web page or an interview. */
  kind: "article" | "book" | "chapter" | "";
}

/** A work as the server found it (`lookedUpWork` in @scholarkit/contracts). */
export interface FoundVersion {
  type: string;
  author: string[];
  editor: string[];
  title: string;
  year: string;
  container: string;
  publisher: string;
  place: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  url: string;
  isbn: string;
  arxiv: string;
  pmid: string;
}

export interface NoticesAnswer {
  notices: PaperNotice[];
  current: string;
}

/** `referencesRequest` in @scholarkit/contracts: at most four works at once. */
export interface ReferencesQuestion {
  works: {
    id: string;
    ask: "doi" | "published";
    type?: "article" | "book" | "chapter";
    title: string;
    author: string;
    year: string;
    container?: string;
    doi?: string;
  }[];
}
export interface ReferencesAnswer {
  works: { id: string; work: FoundVersion | null; failed: boolean }[];
}
/** Asks the server for missing DOIs and published versions. */
export type AskReferences = (question: ReferencesQuestion) => Promise<ReferencesAnswer>;

/** Asks the server for the notices of papers whose hash starts like one of these. */
export type AskNotices = (prefixes: string[]) => Promise<NoticesAnswer>;
