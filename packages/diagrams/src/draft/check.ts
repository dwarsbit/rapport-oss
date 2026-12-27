import type { DraftShape } from "./draft";

/** Text as it is compared: without differences in case, quotes, dashes and spaces. */
const flat = (text: string) =>
  text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”„«»]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/[\s\u00a0\u202f]+/g, " ")
    .trim();

/** Numbers that stand on their own: not the 1 of "T1". */
const NUMBER = /(?<![\p{L}\d])\d+(?:[.,]\d+)*/gu;
/** 2,000 and 2.000 are also written as 2000. */
const plain = (number: string) =>
  /^\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*$/.test(number)
    ? number.replace(/[.,]/g, "")
    : number;
const numbersIn = (text: string) =>
  (flat(text).match(NUMBER) ?? []).map((written) => ({ written, is: plain(written) }));

/** What a shape says, held against the text it was made from. */
export interface Check {
  /**
   * The words of the text it comes from; null when the text doesn't have them, and empty where none
   * are needed.
   */
  from: string | null;
  /** Its numbers that the text doesn't have. */
  unknown: string[];
}

/** Whether these words are in the text. */
export const quoted = (words: string, text: string): boolean => {
  // A model may shorten a quote, or end it with a period of its own.
  const parts = flat(words)
    .split(/\s*(?:\.\.\.|…)\s*/)
    .map((part) => part.replace(/^["']|[."',;:]+$/g, ""))
    .filter(Boolean);
  const whole = flat(text);
  return parts.length > 0 && parts.every((part) => whole.includes(part));
};

/** The numbers in some words that a text doesn't have. */
export function unknownNumbers(words: string, text: string): string[] {
  const known = new Set(numbersIn(text).map(({ is }) => is));
  const unknown = numbersIn(words).filter(({ is }) => !known.has(is));
  return [...new Set(unknown.map(({ written }) => written))];
}

export const checked = (
  { text: words, from }: Pick<DraftShape, "text" | "from">,
  text: string,
): Check => ({
  from: from && quoted(from, text) ? from : null,
  unknown: unknownNumbers(words, text),
});
