/**
 * The citations of a Cursive page, each with the sentence it backs: read
 * from the page's Markdown, where a citation is `[@key, p. 4; @other]`
 * (`matchCitation` in @scholarkit/editor). Code is left out.
 */

import { CITED, claimsOf, quotesIn, sentencesOf, withoutCited } from "./text";
import type { FoundCitation } from "./types";

const CITATION = /\[(@[^\]\n]+)\](?![([])/g;
const KEY = /^[\p{L}\p{N}_][\p{L}\p{N}_:.#$%&+?<>~/-]*$/u;

/** The works a citation names, as the editor reads them; null when it is no citation. */
function itemsOf(inner: string): { key: string; locator: string }[] | null {
  const items: { key: string; locator: string }[] = [];
  for (const part of inner.split(";")) {
    const item = /^\s*@([^\s,;]+)\s*(?:,\s*(.*?))?\s*$/u.exec(part);
    if (!item || !KEY.test(item[1]!) || /[.:#$%&+?<>~/-]$/.test(item[1]!)) return null;
    items.push({ key: item[1]!, locator: item[2] ?? "" });
  }
  return items;
}

/** The Markdown with what isn't prose blanked, place for place: front matter, code and comments. */
function proseOnly(markdown: string): string {
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  return (
    markdown
      .replace(/^---\n[\s\S]*?\n---[ \t]*(?=\n|$)/, blank)
      // A fence runs to its closing line, or to the end when it has none.
      .replace(
        /^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|(?![\s\S]))/gm,
        blank,
      )
      .replace(/<!--[\s\S]*?-->/g, blank)
      .replace(/(`+)[^`\n]+?\1/g, blank)
  );
}

/** A block of Markdown as plain text: without list marks, emphasis, links and the like. */
function plainOf(block: string): string {
  return block
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s*(?:>\s*)+/, "")
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "")
        .replace(/^\s*#{1,6}\s+/, "")
        .replace(/^\s*\|?[\s:|-]+\|?\s*$/, "")
        .replace(/\|/g, " "),
    )
    .join(" ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[\^[^\]]+\]/g, "")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/\*\*|__|~~|==/g, "")
    .replace(/(?<![\p{L}\p{N}\\])[*_]|[*_](?![\p{L}\p{N}])/gu, "")
    .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every citation of a page's Markdown, in order, with its sentence and the quotes in it. */
export function citationsInMarkdown(source: string): FoundCitation[] {
  const markdown = source.replace(/\r\n?/g, "\n");
  const prose = proseOnly(markdown);
  const found: FoundCitation[] = [];
  const seen = new Map<string, number>();
  // Blocks end at an empty line.
  const blocks = /(?:[^\n]*\S[^\n]*(?:\n|$))+/g;
  for (const block of prose.matchAll(blocks)) {
    const text = block[0];
    if (!text.includes("[@")) continue;
    const start = block.index;
    const here: Omit<FoundCitation, "sentence" | "before" | "quotes">[] = [];
    const marked = text.replace(CITATION, (raw: string, inner: string, at: number) => {
      const items = itemsOf(inner);
      if (!items) return raw;
      const nth = seen.get(raw) ?? 0;
      seen.set(raw, nth + 1);
      here.push({
        index: found.length + here.length,
        raw,
        nth,
        from: start + at,
        to: start + at + raw.length,
        line: markdown.slice(0, start + at).split("\n").length,
        items,
      });
      return CITED;
    });
    if (!here.length) continue;
    const plain = plainOf(marked);
    // A block quote is the source's words as a whole, with its citation after it.
    const quoted = text
      .split("\n")
      .filter((line) => line.trim())
      .every((line) => /^\s*>/.test(line));
    let at = 0;
    if (quoted) {
      const sentence = withoutCited(plain);
      const inside = quotesIn(sentence);
      for (const citation of here)
        found.push({
          ...citation,
          sentence,
          before: "",
          quotes: inside.length ? inside : quotesIn(`“${sentence}”`),
        });
      continue;
    }
    let before = "";
    for (const piece of sentencesOf(plain)) {
      const whole = withoutCited(piece);
      for (const claim of claimsOf(piece)) {
        if (at >= here.length) break;
        found.push({
          ...here[at++]!,
          sentence: claim.text,
          before: claim.before || before,
          quotes: quotesIn(claim.text),
        });
      }
      before = whole;
    }
  }
  return found;
}
