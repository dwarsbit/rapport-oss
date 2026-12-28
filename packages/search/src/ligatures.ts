// Some PDFs put a space after each fi and fl that is set as one glyph, so their text reads
// "confi rmation" and "fl exibility", and neither search nor a quote finds the word. Binder and
// the server read a PDF's text with these, so both give the same text.
//
// "fi" and "fl" also end real words ("filosofi", "sci-fi"), so a space only goes from a PDF that
// shows it splits words: "fi" or "fl" stands alone before more letters ("fi rst"), and hardly ever
// goes straight on into a word ("first").

/** A split ligature: the space between fi or fl and the rest of its word. */
const SPLIT = /(?<=f[il]) (?=\p{Ll})/gu;
/** fi or fl alone at the start of a word, as in "fi rst": no language writes that. */
const ALONE = /(?<![\p{L}\p{N}])f[il] (?=\p{Ll})/gu;
/** fi or fl as they should be, inside a word. */
const WHOLE = /f[il](?=\p{Ll})/gu;

/** The most pages looked at before a PDF is taken to be as it should. */
export const LIGATURE_PAGES = 12;
/** How far one count must lead the other before the rest of the pages don't matter. */
const CLEAR = 6;

/**
 * Whether these pages split words after fi and fl: true or false once it is clear, else null, to
 * ask again with more pages. `last`: there are no more.
 */
export function splitsLigatures(pages: string[], last: boolean): boolean | null {
  const text = pages.join("\n");
  const split = text.match(ALONE)?.length ?? 0;
  const whole = text.match(WHOLE)?.length ?? 0;
  if (Math.abs(split - whole) >= CLEAR || last) return split > whole;
  return null;
}

/**
 * The pieces of a page's text with split words made whole. The space can sit in a piece or be one
 * of its own, so they are read as one text. A line's end isn't a space, and stays.
 */
export function joinLigatures<Piece extends { str: string; hasEOL?: boolean }>(
  pieces: Piece[],
): Piece[] {
  const text = pieces.map((one) => one.str + (one.hasEOL ? "\n" : "")).join("");
  const drop = new Set([...text.matchAll(SPLIT)].map((match) => match.index));
  if (!drop.size) return pieces;
  let at = 0;
  return pieces.map((one) => {
    const start = at;
    at += one.str.length + (one.hasEOL ? 1 : 0);
    const str = one.str
      .split("")
      .filter((_, n) => !drop.has(start + n))
      .join("");
    return str === one.str ? one : { ...one, str };
  });
}

/** Words with every split fi and fl made whole, as for a quote taken before Binder joined them. */
export const joinedLigatures = (text: string) => text.replace(SPLIT, "");
