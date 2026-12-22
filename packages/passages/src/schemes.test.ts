import { describe, expect, it } from "vitest";
import {
  citePassage,
  compare,
  covers,
  readPassage,
  roman,
  type SchemeId,
} from "./index.js";

const text = (id: SchemeId, value: string, volume?: string) =>
  readPassage(id, value, { volume })?.text ?? null;

describe("passages", () => {
  it.each([
    ["stephanus", "514a", "514a"],
    ["stephanus", "514 A", "514a"],
    ["stephanus", "514a-b", "514a–b"],
    ["stephanus", "514a – 514b", "514a–b"],
    ["stephanus", "514a--517c", "514a–517c"],
    ["stephanus", "514a5-9", "514a5–9"],
    ["stephanus", "514a5–b3", "514a5–b3"],
    ["stephanus", "514-521", "514–521"],
    ["stephanus", "514a, 520c", "514a, 520c"],
    ["stephanus", "514a, c", "514a, 514c"],
    ["bekker", "1094a1", "1094a1"],
    ["bekker", "1103a14-18", "1103a14–18"],
    ["bekker", "1103a14–b2", "1103a14–b2"],
    ["bekker", "1103a14–1104b2", "1103a14–1104b2"],
    ["bekker", "1103b", "1103b"],
    ["akademie", "4:421", "4:421"],
    ["akademie", "AA 4:421", "4:421"],
    ["akademie", "Ak. IV, 421", "4:421"],
    ["akademie", "4:421-22", "null"],
    ["akademie", "4:421–425", "4:421–425"],
    ["akademie", "4:421.6", "4:421.6"],
    ["ab", "A51/B75", "A51/B75"],
    ["ab", "a 51 / b 75", "A51/B75"],
    ["ab", "B75-76", "B75–76"],
    ["ab", "Bxvi", "Bxvi"],
    ["ab", "A51/B75–A52/B76", "A51/B75–A52/B76"],
    ["at", "AT VII 25", "AT VII 25"],
    ["at", "VII, 25", "AT VII 25"],
    ["at", "7:25–27", "AT VII 25–27"],
    ["dk", "22B12", "DK 22 B 12"],
    ["dk", "DK 22 B 12", "DK 22 B 12"],
    ["section", "§243", "§ 243"],
    ["section", "243", "§ 243"],
    ["section", "§§243-250", "§§ 243–250"],
    ["decimal", "4.1212", "4.1212"],
    ["decimal", "4.12-4.1212", "null"],
    ["decimal", "4.121–4.13", "4.121–4.13"],
    ["book", "2.37.1", "2.37.1"],
    ["book", "II.37.1", "2.37.1"],
    ["book", "1.1-10", "1.1–10"],
    ["book", "1.1–2.3", "1.1–2.3"],
    ["summa", "I-II, q. 94, a. 2", "I-II, q. 94, a. 2"],
    ["summa", "Ia IIae q94 a2 ad 1", "I-II, q. 94, a. 2, ad 1"],
    ["summa", "I, q. 2, a. 3, co.", "I, q. 2, a. 3, co."],
    ["act", "III.i.56", "3.1.56"],
    ["act", "3.1.56–60", "3.1.56–60"],
    ["verse", "John 13:34", "John 13:34"],
    ["verse", "1 Cor 13:4-7", "1 Cor 13:4–7"],
    ["verse", "1Cor 13,4", "1 Cor 13:4"],
    ["verse", "2:255", "2:255"],
  ] as Array<[SchemeId, string, string]>)("%s reads %s as %s", (id, from, to) => {
    expect(String(text(id, from))).toBe(to);
  });

  it("leaves pages and other words alone", () => {
    for (const other of [
      "p. 12",
      "pp. 12–14",
      "ch. 3",
      "see also",
      "",
      "514a and more",
    ])
      expect(text("stephanus", other)).toBeNull();
    expect(text("section", "p. 12")).toBeNull();
    expect(text("bekker", "12")).toBeNull();
    expect(text("book", "12")).toBeNull();
    // A range runs up.
    expect(text("stephanus", "517c–514a")).toBeNull();
  });

  it("knows the volume of the work", () => {
    expect(text("akademie", "421", "4")).toBe("4:421");
    expect(text("akademie", "421")).toBeNull();
    expect(text("akademie", "421–425", "4")).toBe("4:421–425");
    expect(text("at", "25", "VII")).toBe("AT VII 25");
  });

  it("puts passages in order", () => {
    const at = (id: SchemeId, value: string) => readPassage(id, value)!.spans[0].from;
    expect(compare(at("stephanus", "514b"), at("stephanus", "515a"))).toBeLessThan(0);
    expect(compare(at("stephanus", "514"), at("stephanus", "514b"))).toBe(0);
    expect(compare(at("bekker", "1094b1"), at("bekker", "1094a20"))).toBeGreaterThan(0);
    expect(compare(at("ab", "A51"), at("ab", "B75"))).toBeNull();
    expect(compare(at("ab", "Bxl"), at("ab", "B1"))).toBeLessThan(0);
    expect(
      covers(readPassage("stephanus", "514a–515b")!, at("stephanus", "514e")),
    ).toBe(true);
    expect(
      covers(readPassage("stephanus", "514a–515b")!, at("stephanus", "515c")),
    ).toBe(false);
  });

  it("reads Roman numerals", () => {
    expect([roman("xvi"), roman("IV"), roman("ab"), roman("")]).toEqual([
      16,
      4,
      null,
      null,
    ]);
  });

  it("cites a passage by the work's short title", () => {
    const rep = { numbering: "stephanus", shorthand: "Rep." };
    expect(citePassage(rep, "514a-b")).toEqual({
      text: "514a–b",
      short: "Rep. 514a–b",
    });
    expect(citePassage(rep, "p. 12")).toBeNull();
    expect(citePassage({ numbering: "", shorthand: "Rep." }, "514a")).toBeNull();
    expect(citePassage({ numbering: "bekker", shorthand: "" }, "1094a1")).toEqual({
      text: "1094a1",
      short: null,
    });
    expect(
      citePassage({ numbering: "verse", shorthand: "" }, "John 13:34")?.short,
    ).toBe("John 13:34");
    expect(citePassage({ numbering: "verse", shorthand: "Qur." }, "2:255")?.short).toBe(
      "Qur. 2:255",
    );
    expect(citePassage({ numbering: "dk", shorthand: "" }, "22B12")?.short).toBe(
      "DK 22 B 12",
    );
  });
});
