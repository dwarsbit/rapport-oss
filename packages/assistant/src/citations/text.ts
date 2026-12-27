/**
 * Reading a draft for the citation check: its sentences, the quotes in a
 * sentence, and the page a citation names. Cursive's Markdown and Polemic's
 * LaTeX both come down to plain text first (`markdown.ts` here, and Polemic's
own `citation-check.ts`, which reads LaTeX with the app's prose reader).
 */

/** Stands where a citation stood in the plain text, so each sentence knows its citations. */
export const CITED = "\uFFFC";

/** Words a period follows without ending the sentence. */
const SHORT =
  /(?:^|[\s(["“‘])(?:e\.g|i\.e|cf|vs|viz|etc|ca|c|approx|dr|mr|mrs|ms|prof|st|p|pp|ch|chap|chs|sec|vol|vols|no|nos|ed|eds|trans|fig|figs|ibid|op|cit|al|esp|resp|\p{Lu})\.$/iu;

/**
 * The sentences of a block of plain text, each with the citations in it. A
 * citation that follows the period (“… race.” [@mill]) belongs to the sentence
 * before it, as the writer means it.
 */
export function sentencesOf(plain: string): string[] {
  const text = plain
    .replace(/\s+/g, " ")
    // A citation after the closing punctuation moves in front of it.
    .replace(
      new RegExp(
        `([.!?…]["”’»)]?)((?:\\s*${CITED})+)(?=\\s+["“‘«(]?[\\p{Lu}\\d]|\\s*$)`,
        "gu",
      ),
      "$2$1",
    )
    .trim();
  const pieces = text.split(/(?<=[.!?…]["”’»)]?)\s+(?=["“‘«(]?[\p{Lu}\d])/u);
  const sentences: string[] = [];
  for (const piece of pieces) {
    const last = sentences.length - 1;
    if (last >= 0 && SHORT.test(sentences[last]!.replaceAll(CITED, "").trimEnd()))
      sentences[last] += ` ${piece}`;
    else sentences.push(piece);
  }
  return sentences.filter((sentence) => sentence.trim());
}

/** A sentence without the marks of its citations, as the reader sees it. */
export const withoutCited = (sentence: string) =>
  sentence
    .replace(new RegExp(`\\s*${CITED}`, "g"), "")
    .replace(/\(\s*\)|\[\s*\]/g, "")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

/**
 * What each citation of a sentence backs. One citation backs its sentence.
 * Where a sentence has several (“Berlin called this X [1], and Tocqueville
 * feared Y [2]”), each backs the words since the one before it, and citations
 * that stand together back the same words.
 */
export function claimsOf(sentence: string): { text: string; before: string }[] {
  const parts = sentence.split(CITED);
  const count = parts.length - 1;
  if (count < 1) return [];
  const whole = withoutCited(sentence);
  const own = parts.slice(0, count).map((part) => withoutCited(part));
  // Words after the last citation belong to it, when there is more than a closing mark.
  const tail = withoutCited(parts[count]!);
  const wordy = (text: string) => /[\p{L}\p{N}]{2}/u.test(text);
  if (own.filter(wordy).length <= 1 && !(wordy(tail) && wordy(own[count - 1]!)))
    return own.map(() => ({ text: whole, before: "" }));
  const claims: { text: string; before: string }[] = [];
  let said = "";
  for (const part of own) {
    const last = claims[claims.length - 1];
    if (!wordy(part) && last) {
      claims.push({ ...last });
      continue;
    }
    const text = part.replace(/^[\s,;:.)\]–—-]+/, "").trim();
    claims.push({ text, before: said });
    said = said ? `${said} ${part}`.trim() : part;
  }
  return claims;
}

/** A quote counts from three words on: fewer is a term in quotation marks. */
const QUOTE_WORDS = 3;
const QUOTE_LETTERS = 12;

/** What the writer changed inside a quote, as editors mark it: [sic], [t]he, [the author]. */
const asWritten = (quote: string) =>
  quote
    .replace(/\s*\[sic\]/gi, "")
    .replace(/\[(\p{L})\](?=\p{L})/gu, "$1")
    .replace(/\[[^\]]*\]/g, "…")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The quotes in a sentence, without their quotation marks: what stands
 * between “ and ”, " and ", « and », „ and “, or ‘ and ’ outside those.
 */
export function quotesIn(sentence: string): string[] {
  const found: { at: number; text: string }[] = [];
  let rest = sentence;
  const take = (pattern: RegExp) => {
    rest = rest.replace(pattern, (whole: string, inner: string, at: number) => {
      found.push({ at, text: inner });
      // The same length, so later places still fit; no quotation marks are left in it.
      return " ".repeat(whole.length);
    });
  };
  take(/“([^“”]+)”/g);
  take(/„([^„“”]+)[“”]/g);
  take(/«\s*([^«»]+?)\s*»/g);
  take(/"([^"]+)"/g);
  take(/‘([^‘]+?)’(?![\p{L}\p{N}])/gu);
  return found
    .sort((a, b) => a.at - b.at)
    .map(({ text }) => asWritten(text))
    .filter(
      (quote) =>
        quote.replace(/[^\p{L}\p{N}]+/gu, "").length >= QUOTE_LETTERS &&
        quote.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length >=
          QUOTE_WORDS,
    );
}

/**
 * The page a citation names, or the first and last of a range: “p. 31”,
 * “pp. 31–33”, “131-3”, “31”. Null for a chapter, a section or a note.
 */
export function pageOf(locator: string): { page: number; pageTo?: number } | null {
  const text = locator.trim();
  const match =
    /^pp?\.?\s*(\d{1,5})(?:\s*[-–—]\s*(\d{1,5}))?(?![\p{L}\d])/iu.exec(text) ??
    /^(\d{1,5})(?:\s*[-–—]\s*(\d{1,5}))?(?:\s*ff?\.?)?$/u.exec(text);
  if (!match) return null;
  const page = Number(match[1]);
  if (!page) return null;
  if (!match[2]) return { page };
  // “131-3” is 131 to 133.
  let pageTo = Number(match[2]);
  if (pageTo < page && match[2]!.length < match[1]!.length)
    pageTo = Number(match[1]!.slice(0, match[1]!.length - match[2]!.length) + match[2]);
  return pageTo > page ? { page, pageTo } : { page };
}

/** Text as it is compared: one space between words, plain quotation marks and dashes, no case. */
export const comparable = (text: string) =>
  text
    .replace(/\u00AD/g, "")
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’‚]/g, "'")
    .replace(/[‐-—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/(\p{L})- (\p{Ll})/gu, "$1$2");

/** A short, stable name for some text: the same text gives the same name. */
export function printOf(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
