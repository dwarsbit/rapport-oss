import { wordRanges, type TextBlock } from "./blocks";
import {
  noScores,
  pickLanguage,
  scoreLanguages,
  type PickedLanguage,
  type Scores,
} from "./detect";
import { languageCodes, type Language } from "./languages";
import {
  chunkBlocks,
  joinBlocks,
  splitMatches,
  type GrammarMatch,
  type LtMatch,
} from "./languagetool";
import type { WritingStore } from "./settings";
import { SpellState } from "./spell";
import { readWordList } from "./word-list";

/** A word that isn't in the dictionary of its paragraph's language. */
export interface SpellingIssue {
  kind: "spelling";
  from: number;
  to: number;
  word: string;
  language: Language;
}

/** Something LanguageTool says about a paragraph. */
export interface GrammarIssue extends GrammarMatch {
  kind: "grammar";
}

export type WritingIssue = SpellingIssue | GrammarIssue;

/** Sends LanguageTool's fields to the server's POST /api/grammar/v2/check. */
export type SendGrammar = (
  fields: Record<string, string>,
) => Promise<{ status: number; body: string }>;

/** The server's limit per check (GRAMMAR_MAX_CHARS). */
const MAX_CHARS = 100_000;
/** How long to wait when the server says there were too many checks, or doesn't answer. */
const WAIT_MS = 60_000;
/** Paragraphs kept in each cache, so a long day of writing doesn't fill the memory. */
const KEEP = 5_000;
const SUGGESTIONS = 4;
/** Languages that write compounds as one word. */
const COMPOUNDS: readonly Language[] = ["nl", "de"];

const ENGLISH = ["en-US", "en-GB", "en-CA", "en-AU", "en-NZ", "en-ZA"];

/** A language as LanguageTool names it: its rules differ per kind of English. */
function toolLanguage(language: Language): string {
  if (language === "de") return "de-DE";
  if (language !== "en") return language;
  const mine = typeof navigator === "undefined" ? [] : (navigator.languages ?? []);
  return mine.find((tag) => ENGLISH.includes(tag)) ?? "en-US";
}

function remember<T>(cache: Map<string, T>, key: string, value: T) {
  if (cache.size >= KEEP) cache.clear();
  cache.set(key, value);
}

/**
 * Checks an app's text: spelling on this device, with Polemic's word lists, and grammar
 * through the server. Each paragraph is checked in its own language.
 */
export class WritingChecks {
  private readonly dictionaries = new Map<Language, Promise<SpellState>>();
  /** The dictionaries that have loaded. */
  private readonly loaded = new Map<Language, SpellState>();
  private readonly spelled = new Map<string, SpellingIssue[]>();
  private readonly checked = new Map<string, GrammarMatch[]>();
  private readonly scored = new Map<string, Scores>();
  private waitUntil = 0;
  private refused = false;

  constructor(
    readonly store: WritingStore,
    /** The open project, for the words it ignores. */
    readonly project: string,
    private readonly load: (language: Language) => Promise<string>,
    /** Absent without an account: grammar isn't checked then. */
    private readonly send?: SendGrammar,
  ) {}

  subscribe = (listener: () => void) => this.store.subscribe(listener);

  get spellingOn() {
    return this.store.get().spelling;
  }

  /** Whether there is an account to check grammar with. */
  get hasServer() {
    return Boolean(this.send);
  }

  get grammarOn() {
    return Boolean(this.send) && this.store.get().grammar && !this.refused;
  }

  private score(text: string): Scores {
    const known = this.scored.get(text);
    if (known) return known;
    const scores = scoreLanguages(text);
    remember(this.scored, text, scores);
    return scores;
  }

  /** The language each block is checked in; null for one in a language that isn't turned on. */
  languagesOf(blocks: readonly TextBlock[]): (PickedLanguage | null)[] {
    const { language, languages } = this.store.get();
    if (language) return blocks.map(() => ({ language, sure: true }));
    const page = noScores();
    const each = blocks.map((block) => this.score(block.text));
    for (const scores of each)
      for (const code of languageCodes) page[code] += scores[code];
    return each.map((scores) => pickLanguage(scores, page, languages));
  }

  private dictionary(language: Language): Promise<SpellState> {
    let state = this.dictionaries.get(language);
    if (!state) {
      state = this.load(language).then((text) => {
        const { words, common } = readWordList(text);
        const spell = new SpellState(words, [], {
          common,
          compounds: COMPOUNDS.includes(language),
        });
        this.loaded.set(language, spell);
        return spell;
      });
      this.dictionaries.set(language, state);
      // A list that didn't load is tried again on the next check.
      state.catch(() => this.dictionaries.delete(language));
    }
    return state;
  }

  /** The words of each block that aren't in its language's dictionary, yours or the project's. */
  async spelling(blocks: readonly TextBlock[]): Promise<SpellingIssue[][]> {
    if (!this.spellingOn) return blocks.map(() => []);
    const languages = this.languagesOf(blocks);
    const found = await Promise.all(
      blocks.map(async (block, index) => {
        const picked = languages[index];
        if (!picked) return [];
        const { language, sure } = picked;
        // A short text may well be in another language you write in: a word is wrong when
        // none of them has it.
        const others = sure
          ? []
          : this.store.get().languages.filter((l) => l !== language);
        const key = `${[language, ...others].join()}\n${JSON.stringify(block.placeholders)}\n${block.text}`;
        const known = this.spelled.get(key);
        if (known) return known;
        const dictionaries = await Promise.all(
          [language, ...others].map((one) => this.dictionary(one)),
        );
        const issues = wordRanges(block)
          .filter(({ word }) => !dictionaries.some((one) => one.checkOne(word)))
          .map((range): SpellingIssue => ({ kind: "spelling", language, ...range }));
        remember(this.spelled, key, issues);
        return issues;
      }),
    );
    const right = new Set([
      ...this.store.get().words,
      ...this.store.ignoredIn(this.project),
    ]);
    return found.map((issues) =>
      issues.filter(({ word }) => !right.has(word.toLowerCase())),
    );
  }

  /** Corrections for a word, the likeliest first. */
  suggest(issue: SpellingIssue): string[] {
    return this.loaded.get(issue.language)?.suggest(issue.word, SUGGESTIONS) ?? [];
  }

  /**
   * What LanguageTool says about each block; null when it can't be asked now, so what is
   * shown stays. Only paragraphs that changed are sent.
   */
  async grammar(blocks: readonly TextBlock[]): Promise<GrammarIssue[][] | null> {
    if (!this.grammarOn) return blocks.map(() => []);
    const languages = this.languagesOf(blocks).map((picked) => picked?.language);
    const keyOf = (index: number) => `${languages[index]}\n${blocks[index].text}`;
    const missing = new Map<Language, Set<string>>();
    blocks.forEach((block, index) => {
      const language = languages[index];
      if (!language || this.checked.has(keyOf(index))) return;
      const texts = missing.get(language) ?? new Set();
      missing.set(language, texts.add(block.text));
    });
    for (const [language, texts] of missing) {
      if (!(await this.ask(language, [...texts]))) return null;
    }
    const off = new Set(this.store.get().offRules);
    return blocks.map((block, index) =>
      (this.checked.get(keyOf(index)) ?? [])
        .filter(
          (issue) =>
            !off.has(issue.rule) &&
            // About a citation or an equation, which the writer didn't write as text.
            !block.placeholders.some((p) => issue.from < p.to && p.from < issue.to),
        )
        .map((issue): GrammarIssue => ({ kind: "grammar", ...issue })),
    );
  }

  private async ask(language: Language, texts: string[]): Promise<boolean> {
    for (const chunk of chunkBlocks(texts, MAX_CHARS)) {
      if (!this.send || Date.now() < this.waitUntil) return false;
      const part = chunk.map((index) => texts[index]);
      const { text, starts } = joinBlocks(part);
      try {
        const answer = await this.send({
          text,
          language: toolLanguage(language),
          // Spelling has its own check, and notes have lists without capitals.
          disabledCategories: "TYPOS",
          disabledRules: "UPPERCASE_SENTENCE_START",
        });
        if (answer.status === 401 || answer.status === 404) {
          // Signed out, or a server without LanguageTool: until the app opens again.
          this.refused = true;
          return false;
        }
        if (answer.status !== 200) throw new Error(`Grammar answered ${answer.status}`);
        const { matches } = JSON.parse(answer.body) as { matches: LtMatch[] };
        splitMatches(matches, part, starts).forEach((issues, index) =>
          remember(this.checked, `${language}\n${part[index]}`, issues),
        );
      } catch {
        this.waitUntil = Date.now() + WAIT_MS;
        return false;
      }
    }
    return true;
  }

  addWord = (word: string) => this.store.addWord(word);
  ignore = (word: string) => this.store.ignore(this.project, word);
  turnOffRule = (rule: string) => this.store.turnOffRule(rule);
}
