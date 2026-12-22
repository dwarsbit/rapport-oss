/**
 * What is checked: the text of one paragraph, heading or cell, with the parts that aren't
 * the writer's words (code, math, citations) held by a placeholder.
 */
export interface TextBlock {
  text: string;
  placeholders: readonly { from: number; to: number }[];
}

export interface WordRange {
  from: number;
  to: number;
  word: string;
}

/** Letters of any script, with apostrophe-joined parts (don't, l'eau). */
const WORD = /\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*/gu;
/** Web and mail addresses, paths, file names and names with digits or underscores in them. */
const NOT_PROSE = /\S*(?:[@\\_#\d]|:\/\/|\w\/\w|\p{L}\.\p{L}{2,})\S*/gu;
const CONTRACTION_SUFFIXES = new Set(["s", "t", "re", "ve", "ll", "d", "m"]);

const overlaps = (
  ranges: readonly { from: number; to: number }[],
  from: number,
  to: number,
) => ranges.some((range) => range.from < to && from < range.to);

/** The words of a block to spellcheck: no acronyms, addresses, code or single letters. */
export function wordRanges({ text, placeholders }: TextBlock): WordRange[] {
  const skipped = [...placeholders];
  for (const match of text.matchAll(NOT_PROSE))
    skipped.push({ from: match.index, to: match.index + match[0].length });
  const ranges: WordRange[] = [];
  for (const match of text.matchAll(WORD)) {
    const token = match[0];
    let at = match.index;
    if (overlaps(skipped, at, at + token.length)) continue;
    for (const [index, part] of token.split(/['’]/).entries()) {
      const suffix = index > 0 && CONTRACTION_SUFFIXES.has(part.toLowerCase());
      // An acronym (GDPR, PDFs), or a name written as one word (JavaScript).
      const name = /\p{Lu}/u.test(part.slice(1));
      if (part.length > 1 && !suffix && !name)
        ranges.push({ from: at, to: at + part.length, word: part });
      at += part.length + 1;
    }
  }
  return ranges;
}
