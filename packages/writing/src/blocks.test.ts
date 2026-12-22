import { describe, expect, it } from "vitest";
import { wordRanges } from "./blocks";

const words = (text: string, placeholders: { from: number; to: number }[] = []) =>
  wordRanges({ text, placeholders }).map(({ word }) => word);

describe("wordRanges", () => {
  it("reads words with their places", () => {
    expect(wordRanges({ text: "Say it’s so", placeholders: [] })).toEqual([
      { from: 0, to: 3, word: "Say" },
      { from: 4, to: 6, word: "it" },
      { from: 9, to: 11, word: "so" },
    ]);
  });

  it("skips acronyms, addresses, names in code and single letters", () => {
    expect(
      words(
        "The GDPR and PDFs at https://example.org/thesis or me@uni.nl: a JavaScript",
      ),
    ).toEqual(["The", "and", "at", "or"]);
    expect(words("open notes.md, my_file and src/lib")).toEqual(["open", "and"]);
  });

  it("splits what an apostrophe joins", () => {
    expect(words("l'eau d'aujourd'hui don't")).toEqual([
      "eau",
      "aujourd",
      "hui",
      "don",
    ]);
  });

  it("keeps words at the end of a sentence", () => {
    expect(words("It ends here. Then/now")).toEqual(["It", "ends", "here"]);
  });

  it("skips placeholders", () => {
    expect(words("as X says", [{ from: 3, to: 4 }])).toEqual(["as", "says"]);
  });
});
