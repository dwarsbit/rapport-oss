import { t, tn } from "@scholarkit/i18n";

/** A recording's length: "40 min", "1 h 12 min". */
export function lengthOf(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return t("{minutes} min", { minutes: m });
  if (!m) return t("{hours} h", { hours: h });
  return t("{hours} h {minutes} min", { hours: h, minutes: m });
}

/** A month's minutes as hours: "10 hours", "1 hour", "1 h 30 min". */
export function hoursOf(minutes: number): string {
  if (minutes % 60) return lengthOf(minutes * 60);
  return tn(minutes / 60, "{count} hour", "{count} hours");
}

/** A file's size: "34 MB". */
export function sizeOf(bytes: number): string {
  if (bytes < 1024 * 1024)
    return t("{size} KB", { size: Math.max(1, Math.round(bytes / 1024)) });
  return t("{size} MB", { size: Math.round(bytes / 1024 / 1024) });
}

/** The languages Mistral's transcription knows, by their two-letter codes. */
export const SPOKEN_LANGUAGES = [
  "en",
  "nl",
  "de",
  "fr",
  "es",
  "it",
  "pt",
  "ru",
  "zh",
  "ja",
  "ko",
  "hi",
  "ar",
] as const;

/** A language's name in the interface's language: "Dutch", "Nederlands". */
export function languageName(code: string, interfaceLanguage: string): string {
  try {
    const name = new Intl.DisplayNames([interfaceLanguage], { type: "language" }).of(
      code,
    );
    return name
      ? name.charAt(0).toLocaleUpperCase(interfaceLanguage) + name.slice(1)
      : code;
  } catch {
    return code;
  }
}
