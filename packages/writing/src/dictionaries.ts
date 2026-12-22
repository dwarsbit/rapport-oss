/**
 * Where the word lists are, for the apps that check spelling. Only they import this module:
 * a build that does ships the lists (lists/), each loaded when its language is first checked.
 */

import de from "../lists/de.txt?url";
import en from "../lists/en.txt?url";
import es from "../lists/es.txt?url";
import fr from "../lists/fr.txt?url";
import it from "../lists/it.txt?url";
import nl from "../lists/nl.txt?url";
import type { Language } from "./languages";

const files: Record<Language, string> = { de, en, es, fr, it, nl };

/** The packed words of a language. */
export async function loadDictionary(language: Language): Promise<string> {
  const response = await fetch(files[language]);
  if (!response.ok)
    throw new Error(`The ${language} word list answered ${response.status}`);
  return response.text();
}
