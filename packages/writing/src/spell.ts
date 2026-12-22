/**
 * The spellchecker of Cursive, Binder and Polemic in the browser: a port of the
 * desktop Polemic's src-tauri/src/spell.rs, with the same word lists and the
 * same suggestions (spell.test.ts mirrors its tests). Cursive and Binder also
 * tell it which words are common, for better suggestions and for compounds.
 */

/** Words a downloaded frequency list needs this many uses of to count. */
export const MIN_WORD_FREQUENCY = 5;

/** The words of a hermitdave/FrequencyWords list ("word count" lines). */
export function parseFrequencyList(content: string): string[] {
  const words: string[] = [];
  for (const line of content.split("\n")) {
    const [word, count] = line.trim().split(/\s+/);
    if (word && count && Number(count) >= MIN_WORD_FREQUENCY) {
      words.push(word.toLowerCase());
    }
  }
  return words;
}

/** Optimal string alignment distance, or null when it is above `max`. */
export function editDistance(a: string[], b: string[], max: number): number | null {
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = new Array<number>(b.length + 1).fill(i);
    let best = row[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], prev2[j - 2] + 1);
      }
      best = Math.min(best, row[j]);
    }
    if (best > max) return null;
    prev2 = prev;
    prev = row;
  }
  const distance = prev[b.length];
  return distance <= max ? distance : null;
}

const isUpper = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();
const isLower = (c: string) => c !== c.toUpperCase() && c === c.toLowerCase();

/** `word` in the case of `original`: ALL CAPS, Capitalized or as is. */
function matchCase(original: string, word: string): string {
  const chars = [...original];
  const firstUpper = chars.length > 0 && isUpper(chars[0]);
  if (firstUpper && chars.length > 1 && chars.every((c) => !isLower(c))) {
    return word.toUpperCase();
  }
  if (firstUpper) {
    const [first = "", ...rest] = [...word];
    return first.toUpperCase() + rest.join("");
  }
  return word;
}

const CONTRACTION_SUFFIXES = ["s", "t", "re", "ve", "ll", "d", "m", "er"];

/** Compares as Rust's derived tuple order: numbers, then false before true, then strings. */
type Candidate = [number, boolean, boolean, boolean, number, string];

function compareCandidates(a: Candidate, b: Candidate): number {
  for (let i = 0; i < 5; i++) {
    if (a[i] !== b[i]) return Number(a[i]) - Number(b[i]);
  }
  return a[5] < b[5] ? -1 : a[5] > b[5] ? 1 : 0;
}

/** Code points in order, as Rust's sorted chars. */
const sortedChars = (chars: string[]) =>
  [...chars].sort((x, y) => x.codePointAt(0)! - y.codePointAt(0)!).join("");

/** Whether a word has more than two letters that aren't in `letters`. */
function hasOthers(word: string, letters: ReadonlySet<string>): boolean {
  let others = 0;
  for (const char of word) if (!letters.has(char) && ++others > 2) return true;
  return false;
}

/** The shortest part of a compound. */
const MIN_PART = 4;

export interface SpellOptions {
  /** The words used most: suggested first, and the parts a compound may have. */
  common?: ReadonlySet<string>;
  /**
   * The language writes compounds as one word, as Dutch and German do: common words
   * after each other are right, also with an s between them (onderzoeksvraag).
   */
  compounds?: boolean;
}

export class SpellState {
  private known: Set<string>;

  constructor(
    words: Iterable<string>,
    userWords: readonly string[] = [],
    private readonly options: SpellOptions = {},
  ) {
    this.known = new Set(words);
    for (const word of userWords) this.known.add(word.toLowerCase());
  }

  /** The bundled English list, one word per line. */
  static fromLines(text: string, userWords: readonly string[] = []): SpellState {
    const words: string[] = [];
    for (const line of text.split("\n")) {
      const word = line.trim().toLowerCase();
      if (word) words.push(word);
    }
    return new SpellState(words, userWords);
  }

  check(words: readonly string[]): boolean[] {
    return words.map((word) => this.checkOne(word));
  }

  checkOne(word: string): boolean {
    const lower = word.toLowerCase();
    if (this.known.has(lower)) return true;
    const apostrophe = lower.indexOf("'");
    if (apostrophe >= 0) {
      const stem = lower.slice(0, apostrophe);
      const suffix = lower.slice(apostrophe + 1);
      if (this.known.has(stem) && CONTRACTION_SUFFIXES.includes(suffix)) return true;
    }
    return Boolean(this.options.compounds) && this.isCompound(lower, 2);
  }

  /** Whether the word is two or, with `joins` left, three common words written as one. */
  private isCompound(word: string, joins: number): boolean {
    const common = this.options.common;
    if (!common || joins === 0) return false;
    for (let at = MIN_PART; at <= word.length - MIN_PART; at++) {
      const left = word.slice(0, at);
      const joined =
        common.has(left) ||
        (left.endsWith("s") && at > MIN_PART && common.has(left.slice(0, -1)));
      if (!joined) continue;
      const right = word.slice(at);
      if (common.has(right) || this.isCompound(right, joins - 1)) return true;
    }
    return false;
  }

  /** Corrections for a misspelled word, closest first. */
  suggest(word: string, limit: number): string[] {
    const target = [...word.toLowerCase()];
    const first = target[0];
    const sortedTarget = sortedChars(target);
    const letters = new Set(word.toLowerCase());
    const found: Candidate[] = [];
    for (const candidate of this.known) {
      // Cheap length check first: code units bound code points from above.
      if (candidate.length < target.length - 2 || candidate.includes("'")) continue;
      // Every letter the word doesn't have is at least one edit.
      if (hasOthers(candidate, letters)) continue;
      const chars = [...candidate];
      const lengthGap = Math.abs(chars.length - target.length);
      if (lengthGap > 2) continue;
      const distance = editDistance(target, chars, 2);
      if (distance === null || distance === 0) continue;
      found.push([
        distance,
        this.options.common ? !this.options.common.has(candidate) : false,
        sortedChars(chars) !== sortedTarget,
        chars[0] !== first,
        lengthGap,
        candidate,
      ]);
    }
    found.sort(compareCandidates);
    return found.slice(0, limit).map((c) => matchCase(word, c[5]));
  }

  add(word: string): void {
    this.known.add(word.toLowerCase());
  }
}
