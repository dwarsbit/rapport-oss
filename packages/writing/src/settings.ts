import { currentLanguage } from "@scholarkit/i18n";
import { isLanguage, languageCodes, likelyLanguages, type Language } from "./languages";

/** What an app checks, kept on this device. */
export interface WritingSettings {
  spelling: boolean;
  /** The languages you write in. */
  languages: Language[];
  /** The language of every text, or null to find it per paragraph among `languages`. */
  language: Language | null;
  /** Your dictionary: words that are right in every project. */
  words: string[];
  /** Grammar and style, through the Scholarkit server. */
  grammar: boolean;
  /** LanguageTool's rules you turned off. */
  offRules: string[];
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one) => typeof one === "string") : [];

/** An app's writing settings, with what each project ignores. */
export class WritingStore {
  private settings: WritingSettings;
  private ignored: Record<string, string[]>;
  private readonly listeners = new Set<() => void>();

  constructor(
    /** The app's name in storage, such as "cursive". */
    readonly app: string,
    /** Whether grammar is on until the reader says otherwise. */
    private readonly grammarAtFirst: boolean,
  ) {
    this.settings = this.readSettings();
    this.ignored = this.readIgnored();
    if (typeof window !== "undefined") {
      // Another tab changed them.
      window.addEventListener("storage", (event) => {
        if (event.key !== this.key && event.key !== this.ignoredKey) return;
        this.settings = this.readSettings();
        this.ignored = this.readIgnored();
        this.emit();
      });
    }
  }

  private get key() {
    return `${this.app}.writing`;
  }
  private get ignoredKey() {
    return `${this.app}.writing.ignored`;
  }

  private read(key: string): Record<string, unknown> {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
      return value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private write(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage blocked: it holds until the page reloads.
    }
    this.emit();
  }

  private readSettings(): WritingSettings {
    const stored = this.read(this.key);
    const languages = strings(stored.languages).filter(isLanguage);
    return {
      spelling: stored.spelling !== false,
      languages: languages.length
        ? languages
        : likelyLanguages([
            currentLanguage(),
            ...(typeof navigator === "undefined" ? [] : (navigator.languages ?? [])),
          ]),
      language: isLanguage(stored.language) ? stored.language : null,
      words: strings(stored.words),
      grammar:
        typeof stored.grammar === "boolean" ? stored.grammar : this.grammarAtFirst,
      offRules: strings(stored.offRules),
    };
  }

  private readIgnored(): Record<string, string[]> {
    return Object.fromEntries(
      Object.entries(this.read(this.ignoredKey)).map(([id, words]) => [
        id,
        strings(words),
      ]),
    );
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }

  get = () => this.settings;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  set(change: Partial<WritingSettings>) {
    this.settings = { ...this.settings, ...change };
    // Only what was chosen is kept, so the rest follows a later default.
    this.write(this.key, { ...this.read(this.key), ...change });
  }

  /** Turns a language you write in on or off; the last one stays on. */
  setLanguageOn(language: Language, on: boolean) {
    const languages = languageCodes.filter((code) =>
      code === language ? on : this.settings.languages.includes(code),
    );
    if (languages.length === 0) return;
    const { language: fixed } = this.settings;
    this.set({
      languages,
      ...(fixed && !languages.includes(fixed) ? { language: null } : {}),
    });
  }

  /** Checks every text in this language, or finds it per paragraph (null). */
  setLanguage(language: Language | null) {
    const { languages } = this.settings;
    this.set({
      language,
      ...(language && !languages.includes(language)
        ? {
            languages: languageCodes.filter(
              (code) => code === language || languages.includes(code),
            ),
          }
        : {}),
    });
  }

  addWord(word: string) {
    const lower = word.trim().toLowerCase();
    if (!lower || this.settings.words.includes(lower)) return;
    this.set({ words: [...this.settings.words, lower].sort() });
  }

  removeWord(word: string) {
    this.set({ words: this.settings.words.filter((one) => one !== word) });
  }

  turnOffRule(rule: string) {
    if (this.settings.offRules.includes(rule)) return;
    this.set({ offRules: [...this.settings.offRules, rule] });
  }

  turnOnRule(rule: string) {
    this.set({ offRules: this.settings.offRules.filter((one) => one !== rule) });
  }

  ignoredIn(project: string): readonly string[] {
    return this.ignored[project] ?? [];
  }

  ignore(project: string, word: string) {
    const lower = word.trim().toLowerCase();
    if (!lower || this.ignoredIn(project).includes(lower)) return;
    this.ignored = { ...this.ignored, [project]: [...this.ignoredIn(project), lower] };
    this.write(this.ignoredKey, this.ignored);
  }
}
