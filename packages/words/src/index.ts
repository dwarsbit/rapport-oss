// Counting words as the apps count them, for the apps and for the server: Cursive's pages
// (Markdown) and Polemic's sources (LaTeX, texcount-style, with every suggestion accepted).

export { countWords, pageWords, plainText } from "./markdown.js";
export { countWords as countLatexWords, totalWords } from "./latex/word-count.js";
export type { WordStats } from "./latex/word-count.js";
