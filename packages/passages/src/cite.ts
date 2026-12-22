import { isScheme, readPassage, standsAlone } from "./schemes.js";

/** What a citation has to know of a work to cite a passage in it. */
export interface PassageWork {
  /** The scheme its passages are numbered in; empty when it is cited by its pages. */
  numbering: string;
  /** What citations call it: `Rep.` */
  shorthand: string;
}

/**
 * A passage as the styles that cite a work by its short title write it: `Rep. 514a`, or
 * `John 13:34` on its own. `null` when what follows the key is not a passage, or the work
 * has no short title: the style then cites the work as any other.
 */
export function citePassage(
  work: PassageWork,
  locator: string,
): { text: string; short: string | null } | null {
  if (!isScheme(work.numbering)) return null;
  const passage = readPassage(work.numbering, locator);
  if (!passage) return null;
  const short = work.shorthand
    ? standsAlone(work.numbering, passage.text) && work.numbering === "verse"
      ? passage.text
      : `${work.shorthand} ${passage.text}`
    : standsAlone(work.numbering, passage.text)
      ? passage.text
      : null;
  return { text: passage.text, short };
}
