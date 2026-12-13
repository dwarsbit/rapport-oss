// Text as search reads it, in the apps and on the server alike: Markdown with its syntax
// taken out, a line per block.

/** A line of Markdown with its syntax taken out, as the page shows it. */
export function lineWords(line: string): string {
  return line
    .replace(
      /\[\[([^[\]|\n]+?)(?:\|([^[\]\n]*))?\]\]/g,
      (_w, target: string, label?: string) => (label || target).trim(),
    )
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:>\s?)*(?:\[![a-z]+\])?\s*/i, "")
    .replace(/^\s*(?:#{1,6}|[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "")
    .replace(/<\/?(?:details|summary)(?: open)?>/g, "")
    .replace(/\*\*|__|~~|==|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** `*word*` and `_word_` as the word, leaving a lone `*` or a snake_case name alone. */
function withoutEmphasis(line: string): string {
  return line.replace(
    /(^|[^\p{L}\p{N}*_])([*_])(?=\S)([^*_\n]*?\S)\2(?![\p{L}\p{N}])/gu,
    "$1$3",
  );
}

/** Markdown as the words a page shows, for search: a line per block, a table row as its cells, math and code kept (unlike `plainText`, which counts words). */
export function searchText(markdown: string): string {
  const lines: string[] = [];
  let fence = false;
  // A slide's settings (a `slide` fence) aren't words the page shows.
  let settings = false;
  for (const raw of markdown.split("\n")) {
    const marker = /^\s*(`{3,}|~{3,})\s*(\S*)/.exec(raw);
    if (marker) {
      fence = !fence;
      settings = fence && marker[2] === "slide";
      continue;
    }
    if (fence) {
      if (raw.trim() && !settings) lines.push(raw.trim());
      continue;
    }
    // A table's rule row says nothing; its other rows read as their cells.
    if (/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(raw)) continue;
    const line = /^\s*\|/.test(raw)
      ? raw
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((cell) => lineWords(cell.trim()))
          .join(" · ")
      : lineWords(raw);
    if (line) lines.push(withoutEmphasis(line));
  }
  return lines.join("\n");
}
