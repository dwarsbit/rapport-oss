/** The languages with a word list, by their own names. */
export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "nl", name: "Nederlands" },
  { code: "de", name: "Deutsch" },
  { code: "fr", name: "Français" },
  { code: "es", name: "Español" },
  { code: "it", name: "Italiano" },
] as const;

export type Language = (typeof LANGUAGES)[number]["code"];

export const languageCodes = LANGUAGES.map(({ code }) => code) as readonly Language[];

export const isLanguage = (value: unknown): value is Language =>
  (languageCodes as readonly unknown[]).includes(value);

/** The languages a reader likely writes in: the interface's, the browser's, and English. */
export function likelyLanguages(preferred: readonly string[]): Language[] {
  const found = new Set<Language>();
  for (const tag of preferred) {
    const code = tag.toLowerCase().split("-")[0];
    if (isLanguage(code)) found.add(code);
  }
  found.add("en");
  return languageCodes.filter((code) => found.has(code));
}
