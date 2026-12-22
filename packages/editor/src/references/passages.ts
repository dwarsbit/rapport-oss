import { useEffect, useState } from "react";
import { isScheme, schemeOf, type SchemeId } from "@scholarkit/passages";
import { knownWork } from "@scholarkit/passages/works";
import { binderSource, type BinderPassage } from "./binders";
import type { BinderLink, Reference } from "./reference";

/**
 * Citing a passage by the numbers every edition has: 514a in Plato, 1103a14 in Aristotle. A
 * reference keeps its numbering and what citations call it (`numbering`, `shorthand`); the
 * citation keeps the passage as any other place, `[@plato1892, 514a]`.
 */

/** What a reference says when it is cited by its pages, though its work has numbers. */
export const PAGES = "pages";

type Work = Pick<Reference, "author" | "title" | "numbering" | "shorthand">;

/**
 * A new reference with the numbering its author and title are known to have. A reference that
 * says its numbering, or `pages`, stays as it is.
 */
export function withNumbering<T extends Work>(ref: T): T {
  if (ref.numbering) return ref;
  const known = knownWork(ref.author, ref.title);
  if (!known) return ref;
  return {
    ...ref,
    numbering: known.scheme,
    shorthand: ref.shorthand || known.short,
  };
}

/** The numbering a citation of a work can use, with a passage as an example; null for pages. */
export function passagesOf(ref: Work): {
  scheme: SchemeId;
  /** What citations could call it, when the reference doesn't say. */
  short: string;
  example: string;
} | null {
  if (ref.numbering === PAGES) return null;
  const known = knownWork(ref.author, ref.title);
  const scheme = isScheme(ref.numbering) ? ref.numbering : known?.scheme;
  if (!scheme) return null;
  return {
    scheme,
    short: known?.scheme === scheme ? known.short : "",
    example: schemeOf(scheme).example,
  };
}

/** The passages highlighted in the work's binder, asked when `link` is given. */
export function useHighlightedPassages(link: BinderLink | null): BinderPassage[] {
  const [found, setFound] = useState<{ key: string; passages: BinderPassage[] }>();
  const key = link ? `${link.id}:${link.item}` : "";
  useEffect(() => {
    const source = binderSource();
    if (!link || !source) return;
    let live = true;
    source
      .check([{ binder: link.id, item: link.item, path: link.path || undefined }])
      // Signed out or offline, there is just nothing to choose from.
      .catch(() => [])
      .then((answers) => {
        if (live) setFound({ key, passages: answers[0]?.work?.passages ?? [] });
      });
    return () => {
      live = false;
    };
    // Asked again only for another work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return found?.key === key ? found.passages : [];
}

/** The highlighted passages a typed place may mean: those it starts, or all while it is empty. */
export const matchingPassages = (passages: BinderPassage[], typed: string) => {
  const start = typed.trim().toLowerCase().replace(/-/g, "–");
  return passages.filter(
    ({ ref }) => ref.toLowerCase().startsWith(start) && ref.toLowerCase() !== start,
  );
};
