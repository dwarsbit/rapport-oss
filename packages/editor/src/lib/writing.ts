import { t } from "@scholarkit/i18n";
import type { MenuItem } from "@scholarkit/menu";
import {
  LANGUAGES,
  type GrammarIssue,
  type TextBlock,
  type WritingChecks,
  type WritingIssue,
} from "@scholarkit/writing";

/** The text of one paragraph as it is checked, and where each character is in the page. */
export class CheckedBlock implements TextBlock {
  text = "";
  placeholders: Array<{ from: number; to: number }> = [];
  private readonly places: number[] = [];

  /** Adds words the writer wrote, which start at `at` in the page. */
  words(text: string, at: number) {
    for (let i = 0; i < text.length; i++) this.places.push(at + i);
    this.text += text;
  }

  /** Adds what stands for something that isn't text: "X" for an equation or code. */
  stand(text: string, at: number) {
    this.placeholders.push({
      from: this.text.length,
      to: this.text.length + text.length,
    });
    for (let i = 0; i < text.length; i++) this.places.push(at);
    this.text += text;
  }

  /** Where a part of the text is in the page; null when something else is in between. */
  range(from: number, to: number): { from: number; to: number } | null {
    const start = this.places[from];
    const end = this.places[to - 1] + 1;
    return end - start === to - from ? { from: start, to: end } : null;
  }
}

/** An issue with its place in the page. */
export interface PlacedIssue {
  from: number;
  to: number;
  issue: WritingIssue;
}

/** An editor whose text is checked. */
export interface WritingSurface {
  blocks(): CheckedBlock[];
  /** Where the caret is, or null with words selected. */
  caret(): number | null;
  show(issues: PlacedIssue[]): void;
}

const SPELLING_MS = 400;
const GRAMMAR_MS = 1200;

/** Keeps an editor's underlines in step with its text and with the writing settings. */
export class WritingRunner {
  private spellingTimer: ReturnType<typeof setTimeout> | undefined;
  private grammarTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly unsubscribe: () => void;
  /** What LanguageTool said last, by paragraph: it shows until it says something else. */
  private grammar = new Map<string, GrammarIssue[]>();
  /** Counts the changes, so an answer about older text isn't drawn. */
  private version = 0;
  private typing = false;
  private stopped = false;

  constructor(
    readonly checks: WritingChecks,
    private readonly surface: WritingSurface,
  ) {
    this.unsubscribe = checks.subscribe(() => this.start(0));
    this.start(0);
  }

  /** The text changed. */
  changed() {
    this.typing = true;
    this.start(SPELLING_MS);
  }

  /** The caret moved without typing: the word it left is done. */
  moved() {
    if (!this.typing) return;
    this.typing = false;
    this.start(0);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.spellingTimer);
    clearTimeout(this.grammarTimer);
    this.unsubscribe();
  }

  private start(delay: number) {
    this.version++;
    clearTimeout(this.spellingTimer);
    clearTimeout(this.grammarTimer);
    this.spellingTimer = setTimeout(() => void this.draw(), delay);
    this.grammarTimer = setTimeout(() => void this.askGrammar(), GRAMMAR_MS);
  }

  private async draw() {
    const { version } = this;
    const blocks = this.surface.blocks();
    // Without its word list a language isn't checked; the next change tries again.
    const spelling = await this.checks
      .spelling(blocks)
      .catch(() => blocks.map((): WritingIssue[] => []));
    if (this.stopped || version !== this.version) return;
    // The word you are typing isn't wrong yet.
    const caret = this.typing ? this.surface.caret() : null;
    const placed: PlacedIssue[] = [];
    blocks.forEach((block, index) => {
      const taken = spelling[index];
      const grammar = (this.grammar.get(block.text) ?? []).filter(
        (issue) => !taken.some((word) => word.from < issue.to && issue.from < word.to),
      );
      for (const issue of [...taken, ...grammar]) {
        const range = block.range(issue.from, issue.to);
        if (!range) continue;
        if (caret !== null && caret > range.from && caret <= range.to) continue;
        placed.push({ ...range, issue });
      }
    });
    this.surface.show(placed.sort((a, b) => a.from - b.from || a.to - b.to));
  }

  private async askGrammar() {
    const blocks = this.surface.blocks();
    const found = await this.checks.grammar(blocks);
    if (this.stopped || !found) return;
    this.grammar = new Map(blocks.map((block, index) => [block.text, found[index]]));
    await this.draw();
  }
}

/** Replaces the words an issue is about. */
export type Correct = (text: string) => void;

/**
 * The menu's items about writing: corrections for the issue under the pointer, and the
 * language spelling is checked in.
 */
export function writingEntries(
  checks: WritingChecks,
  issue: WritingIssue | null,
  correct: Correct,
): MenuItem[] {
  const entries: MenuItem[] = [];
  const corrections = (texts: readonly string[]) =>
    texts.map((text): MenuItem => ({
      label: text || t("Remove"),
      strong: true,
      onSelect: () => correct(text),
    }));
  if (issue?.kind === "spelling") {
    const { word } = issue;
    const suggestions = checks.suggest(issue);
    entries.push(
      ...(suggestions.length
        ? corrections(suggestions)
        : [{ label: t("No corrections found"), disabled: true }]),
      "separator",
      {
        label: t("Add “{word}” to dictionary", { word }),
        onSelect: () => checks.addWord(word),
      },
      {
        label:
          checks.store.app === "binder"
            ? t("Ignore in this binder")
            : t("Ignore in this project"),
        onSelect: () => checks.ignore(word),
      },
    );
  } else if (issue) {
    entries.push(
      { note: issue.message },
      ...corrections(issue.replacements.slice(0, 5)),
      "separator",
      {
        label: t("Turn off this rule"),
        onSelect: () => checks.turnOffRule(issue.rule),
      },
    );
  }
  const { store } = checks;
  const { spelling, language } = store.get();
  const checkIn = (next: typeof language) => () => {
    store.setLanguage(next);
    store.set({ spelling: true });
  };
  entries.push({
    label: t("Spelling language"),
    items: [
      {
        label: t("Find automatically"),
        checked: spelling && language === null,
        onSelect: checkIn(null),
      },
      "separator",
      ...LANGUAGES.map(({ code, name }) => ({
        label: name,
        checked: spelling && language === code,
        onSelect: checkIn(code),
      })),
      "separator",
      {
        label: t("Don't check spelling"),
        checked: !spelling,
        onSelect: () => store.set({ spelling: false }),
      },
    ],
  });
  return entries;
}
