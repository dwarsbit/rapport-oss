/**
 * From the citations of a text to what the check works on: one entry for
 * each work a citation names, with how the reader sees it and how the
 * server finds it in the binders.
 */

import { pageOf, printOf } from "./text";
import type { Cited, CitedSource, FoundCitation } from "./types";

/** What the app knows of a cited work: enough to name it and to find it. */
export interface CitedWork {
  /** Names as "Family, Given"; an organization as its name. */
  author: string[];
  year: string;
  source: CitedSource;
  /** Cited by the numbers every edition has, such as 514a: its place is no page of the file. */
  passages?: boolean;
}

/** "Mill, John Stuart" and "John Stuart Mill" are both Mill. */
export const familyName = (name: string) =>
  name.includes(",")
    ? name.split(",")[0]!.trim()
    : (name.trim().split(/\s+/).pop() ?? "");

/** A work as a citation names it in the text: "Mill 1859", "Okafor and Brandt 2021". */
export function workLabel(
  work: Pick<CitedWork, "author" | "year">,
  key: string,
): string {
  const names = work.author.map(familyName).filter(Boolean);
  const who =
    names.length === 0
      ? key
      : names.length === 1
        ? names[0]!
        : names.length === 2
          ? `${names[0]} & ${names[1]}`
          : `${names[0]} et al.`;
  return work.year && names.length ? `${who} ${work.year}` : who;
}

/** A page note as the label shows it: LaTeX's bare "31" and "31–33" get their "p." */
const placeLabel = (locator: string) =>
  /^\d+$/.test(locator)
    ? `p. ${locator}`
    : /^\d+\s*[-–—]\s*\d+$/.test(locator)
      ? `pp. ${locator.replace(/\s*[-–—]\s*/, "–")}`
      : locator;

/**
 * What to check in a text: each cited work of each citation. `workOf` gives
 * the reference behind a key, or null when the text has none.
 */
export function citedIn(
  file: string,
  citations: FoundCitation[],
  workOf: (key: string) => CitedWork | null,
): Cited[] {
  const taken = new Map<string, number>();
  return citations.flatMap((found) =>
    found.items.map(({ key, locator }, item) => {
      const work = workOf(key);
      const name = work ? workLabel(work, key) : key;
      const print = printOf([file, key, locator, found.sentence].join("\n"));
      // The same sentence citing the same work twice: the later ones are numbered.
      const again = taken.get(print) ?? 0;
      taken.set(print, again + 1);
      return {
        id: again ? `${print}~${again}` : print,
        file,
        found,
        item,
        key,
        label: locator
          ? `${name}, ${work?.passages ? locator : placeLabel(locator)}`
          : name,
        ...(work?.passages ? {} : (pageOf(locator) ?? {})),
        source: work?.source ?? null,
      };
    }),
  );
}

/** Whether a citation's quotes are checked, or its sentence as a paraphrase. */
export const kindOf = (cited: Cited): "quote" | "paraphrase" =>
  cited.found.quotes.length ? "quote" : "paraphrase";

/** How many quotes and paraphrases a check would look at, and how many have no reference. */
export function countCited(cited: Cited[]) {
  const known = cited.filter((entry) => entry.source);
  const quotes = known.filter((entry) => kindOf(entry) === "quote").length;
  return {
    quotes,
    paraphrases: known.length - quotes,
    unknown: cited.length - known.length,
  };
}
