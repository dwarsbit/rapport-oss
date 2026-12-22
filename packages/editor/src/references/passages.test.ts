import { describe, expect, it } from "vitest";
import { matchingPassages, passagesOf, withNumbering } from "./passages";
import {
  emptyReference,
  readBibliography,
  writeBibliography,
  type Reference,
} from "./reference";
import { entryPlain, styleById } from "./styles";

const ref = (change: Partial<Reference>): Reference => ({
  ...emptyReference("x"),
  type: "book",
  ...change,
});
const republic = withNumbering(
  ref({
    key: "plato1892",
    author: ["Plato"],
    title: "Republic",
    year: "1892",
    place: "Oxford",
    publisher: "Oxford University Press",
  }),
);
const ethics = withNumbering(
  ref({
    key: "aristotle1999",
    author: ["Aristotle"],
    title: "Nicomachean Ethics",
    year: "1999",
  }),
);
const lee = ref({ key: "lee2020", author: ["Lee, Kim"], title: "Caves", year: "2020" });
const refs = new Map([republic, ethics, lee].map((r) => [r.key, r]));
const numbers = new Map([...refs.keys()].map((key, i) => [key, i + 1]));
const cite = (style: string, ...items: [string, string][]) =>
  styleById(style).citation(
    items.map(([key, locator]) => ({ key, locator })),
    refs,
    numbers,
  );

describe("citing a passage", () => {
  it("follows each style", () => {
    const cited = (style: string) => cite(style, ["plato1892", "514a"]);
    expect(cited("chicago-author-date")).toBe("(Rep. 514a)");
    expect(cited("modern-language-association")).toBe("(Rep. 514a)");
    expect(cited("harvard-cite-them-right")).toBe("(Rep. 514a)");
    expect(cited("apa")).toBe("(Plato, 1892, 514a)");
    expect(cited("ieee")).toBe("[1, 514a]");
    expect(cited("vancouver")).toBe("(1, 514a)");
  });

  it("writes a range the way the numbering does, next to other works", () => {
    expect(
      cite(
        "chicago-author-date",
        ["plato1892", "518c-d"],
        ["aristotle1999", "1103a14-18"],
        ["lee2020", "p. 4"],
      ),
    ).toBe("(Rep. 518c–d; NE 1103a14–18; Lee 2020, 4)");
    expect(cite("apa", ["plato1892", "518c-d"])).toBe("(Plato, 1892, 518c–d)");
  });

  it("keeps author and year without a passage, or with a page of the edition", () => {
    expect(cite("chicago-author-date", ["plato1892", ""])).toBe("(Plato 1892)");
    expect(cite("chicago-author-date", ["plato1892", "p. 223"])).toBe(
      "(Plato 1892, 223)",
    );
    expect(cite("harvard-cite-them-right", ["plato1892", "p. 223"])).toBe(
      "(Plato, 1892, p. 223)",
    );
  });

  it("says in the reference list what the work is cited as", () => {
    const entry = (style: string) => entryPlain(styleById(style), republic);
    expect(entry("chicago-author-date")).toBe(
      "Plato. 1892. Republic. Oxford: Oxford University Press. Cited as Rep.",
    );
    expect(entry("apa")).not.toContain("Cited as");
    expect(entry("ieee")).not.toContain("Cited as");
    expect(entryPlain(styleById("chicago-author-date"), lee)).not.toContain("Cited");
  });
});

describe("a reference's numbering", () => {
  it("comes from its author and title, unless it says its own", () => {
    expect(republic).toMatchObject({ numbering: "stephanus", shorthand: "Rep." });
    expect(withNumbering({ ...republic, numbering: "pages", shorthand: "" })).toEqual({
      ...republic,
      numbering: "pages",
      shorthand: "",
    });
    expect(withNumbering(lee)).toBe(lee);
    expect(passagesOf(lee)).toBeNull();
    expect(passagesOf({ ...republic, numbering: "pages" })).toBeNull();
    expect(passagesOf({ ...republic, numbering: "", shorthand: "" })).toMatchObject({
      scheme: "stephanus",
      short: "Rep.",
    });
  });

  it("is kept in the page", () => {
    const written = writeBibliography([republic]);
    expect(written).toContain("numbering: stephanus\n  shorthand: Rep.");
    expect(readBibliography(written)).toEqual([republic]);
  });

  it("finds the highlighted passages a typed one may be", () => {
    const passages = ["514a", "515a", "518c–d"].map((r) => ({ ref: r, text: "" }));
    const found = (typed: string) =>
      matchingPassages(passages, typed).map((p) => p.ref);
    expect(found("")).toEqual(["514a", "515a", "518c–d"]);
    expect(found("51")).toHaveLength(3);
    expect(found("518c-")).toEqual(["518c–d"]);
    expect(found("514a")).toEqual([]);
  });
});
