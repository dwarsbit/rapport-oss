// Words in Cursive's pages, as Cursive's status line counts them and the server counts a project.

/**
 * The body of a file with the Markdown syntax taken out, for counting
 * words. Equations, citations and the reference list are not words.
 */
export function plainText(markdown: string): string {
  return markdown
    .replace(/^(`{3,})bibliography[ \t]*\n[\s\S]*?\n?\1[ \t]*$/gm, " ")
    .replace(/\[@[^\]\n]+\]/g, " ")
    .replace(/\^\[/g, " ")
    .replace(/^```.*$/gm, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$[^$\n]+\$/g, " ")
    .replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, " ")
    .replace(/<\/?(?:details|summary)(?: open)?>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:>\s?)*(?:\[![a-z]+\])?/gim, " ")
    .replace(/^\s*(?:#{1,6}|[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/gm, " ")
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|?)+\s*$/gm, " ")
    .replace(/\|/g, " ")
    .replace(/\*+|~~|==|`+|\b_+|_+\b/g, "");
}

/** The words in a text: runs of characters between spaces. */
export function countWords(text: string): number {
  return text.trim().match(/\S+/g)?.length ?? 0;
}

/** The words of a Cursive page's file: its body, without the front matter. */
export function pageWords(source: string): number {
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
  return countWords(plainText(body));
}
