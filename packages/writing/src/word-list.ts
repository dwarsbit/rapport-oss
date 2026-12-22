/** A language's words, as scripts/lists.mjs packs them. */
export interface WordList {
  words: Set<string>;
  /** The words used most. */
  common: Set<string>;
}

/** Reads a list of lists/: the common words, a blank line, and the rest. */
export function readWordList(text: string): WordList {
  const words = new Set<string>();
  let common: Set<string> | null = null;
  let before = "";
  for (const line of text.split("\n")) {
    if (line === "") {
      common ??= new Set(words);
      before = "";
      continue;
    }
    before = before.slice(0, parseInt(line[0], 36)) + line.slice(1);
    words.add(before);
  }
  return { words, common: common ?? new Set(words) };
}
