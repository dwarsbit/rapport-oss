// Makes the word lists in lists/ and src/common-words.ts from their sources.
//
//   pnpm lists <folder> <words-en.txt>
//
// <folder> holds the `<language>_full.txt` files of
// https://github.com/hermitdave/FrequencyWords (content/2018), "word count" per line, most
// used first. <words-en.txt> is Polemic's English list (apps/polemic/src-tauri/assets).
//
// A list has the words used most, a blank line, and the rest. Each part is in order, and each
// line holds how many letters it shares with the word before it (one base-36 digit) and what
// follows them, which makes a list a third of its size. src/word-list.ts reads it back.
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { join } from "node:path";

const [folder, english] = process.argv.slice(2);
if (!folder || !english) {
  console.error("usage: node scripts/lists.mjs <folder> <words-en.txt>");
  process.exit(1);
}
const here = new URL("..", import.meta.url).pathname;

/** Uses a word needs to count, as in Polemic (MIN_WORD_FREQUENCY in src/spell.ts). */
const MIN_USES = 5;
/** The words that may be part of a compound. */
const COMMON = 40_000;
/**
 * Uses an English word needs to be added to Polemic's list, which is old and has no website,
 * blog or timeline. Misspellings and slang are used less, or are left out below.
 */
const ENGLISH_USES = 1_000;
/** Speech written down, slang and misspellings: "dont", "somethin", "coulda", "atleast". */
const SPOKEN =
  /^(?:.{3,}in|.*[^aeiou]da|cuz|gonna|gotta|wanna|.*nt|.*fuck.*|.*shit.*|atleast|ofthe|inthe|iast|ther|ieast)$/;
/** The words the language of a paragraph is found by. */
const PROFILE = 400;
const WORD = /^\p{L}+(?:['-]\p{L}+)*$/u;

/**
 * @param {string} language
 * @param {number} uses
 */
function byUse(language, uses = MIN_USES) {
  /** @type {string[]} */
  const words = [];
  const seen = new Set();
  for (const line of readFileSync(join(folder, `${language}_full.txt`), "utf8").split(
    "\n",
  )) {
    const [word, count] = line.trim().toLowerCase().split(/\s+/);
    if (!word || !count || Number(count) < uses || !WORD.test(word)) continue;
    if (seen.has(word)) continue;
    seen.add(word);
    words.push(word);
  }
  return words;
}

/** @param {string[]} words */
function pack(words) {
  let before = "";
  return [...words]
    .sort()
    .map((word) => {
      let shared = 0;
      while (shared < 35 && shared < before.length && before[shared] === word[shared])
        shared++;
      before = word;
      return shared.toString(36) + word.slice(shared);
    })
    .join("\n");
}

/** @type {Record<string, string>} */
const profiles = {};
for (const language of ["en", "nl", "de", "fr", "es", "it"]) {
  const words = byUse(language);
  profiles[language] = words
    .filter((word) => /^\p{L}+$/u.test(word))
    .slice(0, PROFILE)
    .join(" ");
  let common = words.slice(0, COMMON);
  let rest = words.slice(COMMON);
  if (language === "en") {
    // English is Polemic's own list; how often its words are used comes from the other.
    const known = new Set(
      readFileSync(english, "utf8")
        .split("\n")
        .map((word) => word.trim().toLowerCase())
        .filter(Boolean),
    );
    common = common.filter((word) => known.has(word));
    for (const word of common) known.delete(word);
    const added = byUse(language, ENGLISH_USES).filter((word) => !SPOKEN.test(word));
    const extra = readFileSync(join(here, "scripts/words-en-extra.txt"), "utf8")
      .split(/\s+/)
      .filter(Boolean);
    const first = new Set(common);
    rest = [...new Set([...known, ...added, ...extra])].filter(
      (word) => !first.has(word),
    );
  }
  writeFileSync(
    join(here, "lists", `${language}.txt`),
    `${pack(common)}\n\n${pack(rest)}\n`,
  );
  console.log(language, common.length + rest.length);
}
writeFileSync(
  join(here, "src/common-words.ts"),
  `// Made by scripts/lists.mjs: the words each language uses most, to tell them apart.
// From https://github.com/hermitdave/FrequencyWords, CC BY-SA 4.0 (see lists/LICENSE.md).
import type { Language } from "./languages";

export const COMMON_WORDS: Record<Language, string> = {
${Object.entries(profiles)
  .map(([language, words]) => `  ${language}: "${words}",`)
  .join("\n")}
};
`,
);
