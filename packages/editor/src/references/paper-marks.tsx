import { createContext, useContext, type ReactNode } from "react";
import type { Reference } from "./reference";

/**
 * What an app knows about papers beyond their details: that one was
 * retracted, say. The menu that cites a work and the page's reference list
 * show it. The app draws it, since the check lives in
 * `@scholarkit/assistant`; without a provider, as in Binder's notes or a
 * print, nothing is marked.
 */
export interface PaperIds {
  doi: string;
  arxiv: string;
  pmid: string;
}

export interface PaperMarks {
  /** The label a work wears in the menu; null when there is nothing to say. */
  pill: (ids: PaperIds) => ReactNode;
  /** The line below a work in the reference list. */
  line: (ids: PaperIds) => ReactNode;
  /** Asks about works that aren't in the project yet: those the menu offers. */
  look: (works: PaperIds[]) => void;
}

/** Says nothing about any work: for paper, where there is nothing to click. */
export const NO_PAPER_MARKS: PaperMarks = {
  pill: () => null,
  line: () => null,
  look: () => {},
};
const Context = createContext<PaperMarks>(NO_PAPER_MARKS);

export const PaperMarksProvider = Context.Provider;
export const usePaperMarks = () => useContext(Context);

/** What a reference is known by. A page keeps an arXiv ID only in an address. */
export const paperIds = (ref: Pick<Reference, "doi" | "url">): PaperIds => ({
  doi: ref.doi,
  arxiv: /arxiv\.org\/(?:abs|pdf)\/([^?#\s]+?)(?:\.pdf)?$/i.exec(ref.url)?.[1] ?? "",
  pmid: /pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i.exec(ref.url)?.[1] ?? "",
});
