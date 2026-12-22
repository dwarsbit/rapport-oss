/**
 * LanguageTool's /v2/check, the parts every app shares: blocks are joined into
 * as few requests as the server's limit allows, and the matches split back.
 * Offsets are UTF-16 units, as Java and JavaScript count.
 */

/** A grammar or style issue in a block of text. */
export interface GrammarMatch {
  from: number;
  to: number;
  message: string;
  rule: string;
  category: string;
  replacements: string[];
}

/** The blank line joining blocks into one request. */
export const SEPARATOR = "\n\n";

/** A match of LanguageTool's /v2/check answer, the parts read here. */
export interface LtMatch {
  message: string;
  offset: number;
  length: number;
  replacements: { value: string }[];
  rule: { id: string; category: { name: string } };
}

/** The blocks as one text, and each block's start in it. */
export function joinBlocks(blocks: readonly string[]): {
  text: string;
  starts: number[];
} {
  let text = "";
  const starts: number[] = [];
  blocks.forEach((block, i) => {
    if (i > 0) text += SEPARATOR;
    starts.push(text.length);
    text += block;
  });
  return { text, starts };
}

/** Matches in the joined text, back into per-block issues. */
export function splitMatches(
  matches: readonly LtMatch[],
  blocks: readonly string[],
  starts: readonly number[],
): GrammarMatch[][] {
  const out: GrammarMatch[][] = blocks.map(() => []);
  for (const m of matches) {
    let index = starts.length - 1;
    while (index >= 0 && starts[index] > m.offset) index--;
    if (index < 0) continue;
    const from = m.offset - starts[index];
    const to = from + m.length;
    if (to > blocks[index].length) continue; // spans the separator
    out[index].push({
      from,
      to,
      message: m.message,
      rule: m.rule.id,
      category: m.rule.category.name,
      replacements: m.replacements.slice(0, 5).map((r) => r.value),
    });
  }
  return out;
}

/** Block indices in requests of at most `max` units once joined; a
 *  block longer than `max` on its own is left out (it gets no issues). */
export function chunkBlocks(blocks: readonly string[], max: number): number[][] {
  const chunks: number[][] = [];
  let current: number[] = [];
  let length = 0;
  blocks.forEach((block, i) => {
    const size = block.length;
    if (size > max) return;
    const added = current.length === 0 ? size : SEPARATOR.length + size;
    if (length + added > max) {
      chunks.push(current);
      current = [];
      length = size;
    } else {
      length += added;
    }
    current.push(i);
  });
  if (current.length > 0) chunks.push(current);
  return chunks;
}
