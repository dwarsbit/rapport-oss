import { COMMON_WORDS } from "./common-words";
import { languageCodes, type Language } from "./languages";

/** How much a word says about the language: 1 when only one language uses it a lot, else less. */
let weights: Map<string, { languages: Language[]; weight: number }> | null = null;

function weightOf(word: string) {
  if (!weights) {
    weights = new Map();
    for (const language of languageCodes) {
      for (const common of COMMON_WORDS[language].split(" ")) {
        const entry = weights.get(common) ?? { languages: [], weight: 0 };
        entry.languages.push(language);
        entry.weight = 1 / entry.languages.length ** 2;
        weights.set(common, entry);
      }
    }
  }
  return weights.get(word);
}

export type Scores = Record<Language, number>;

export const noScores = (): Scores => ({ en: 0, nl: 0, de: 0, fr: 0, es: 0, it: 0 });

/** How much a text looks like each language, by the short words every sentence has. */
export function scoreLanguages(text: string): Scores {
  const scores = noScores();
  for (const match of text.toLowerCase().matchAll(/\p{L}+/gu)) {
    const entry = weightOf(match[0]);
    if (entry) for (const language of entry.languages) scores[language] += entry.weight;
  }
  return scores;
}

/** Below this, a text has too few telling words to go by. */
const ENOUGH = 1.5;

function best(scores: Scores, among: readonly Language[]): Language {
  return among.reduce((a, b) => (scores[b] > scores[a] ? b : a));
}

export interface PickedLanguage {
  language: Language;
  /** False when the page decided: the text has too few telling words of its own. */
  sure: boolean;
}

/**
 * The language a text is checked in, among the ones the writer turned on. A text with few
 * telling words, such as a heading, goes by the page around it. Null for a text that is
 * clearly in a language that isn't turned on: a quote in French is left alone.
 */
export function pickLanguage(
  scores: Scores,
  page: Scores,
  on: readonly Language[],
): PickedLanguage | null {
  if (on.length === 0) return null;
  const any = best(scores, languageCodes);
  const own = best(scores, on);
  if (!on.includes(any) && scores[any] >= ENOUGH && scores[any] > 2 * scores[own])
    return null;
  if (scores[own] >= ENOUGH) {
    const second = Math.max(0, ...on.filter((l) => l !== own).map((l) => scores[l]));
    if (scores[own] > 1.25 * second) return { language: own, sure: true };
  }
  // Too close to call: the page decides, with this text counted in.
  const together = noScores();
  for (const language of languageCodes)
    together[language] = page[language] + scores[language];
  return { language: best(together, on), sure: false };
}
