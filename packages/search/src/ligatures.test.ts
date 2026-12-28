import { describe, expect, it } from "vitest";
import { joinedLigatures, joinLigatures, splitsLigatures } from "./ligatures.js";

describe("words split after fi and fl", () => {
  it("knows a PDF that splits them", () => {
    const split =
      "The fi rst fi nding is a signifi cant confi rmation of its fl exibility.";
    expect(splitsLigatures([split], true)).toBe(true);
    expect(splitsLigatures([split], false)).toBeNull();
    expect(splitsLigatures([split, split, split], false)).toBe(true);
  });

  it("leaves words that end in fi alone", () => {
    const danish = "Filosofi og geografi er fag. En film om filosofi fik flere priser.";
    expect(splitsLigatures([danish], true)).toBe(false);
    expect(splitsLigatures(["Nothing of the kind."], true)).toBe(false);
  });

  it("joins them inside a piece and between pieces, not over a line's end", () => {
    const pieces = [
      { str: "a confi rmation of the fi" },
      { str: " " },
      { str: "eld in sci-fi", hasEOL: true },
      { str: "novels" },
    ];
    expect(joinLigatures(pieces).map((one) => one.str)).toEqual([
      "a confirmation of the fi",
      "",
      "eld in sci-fi",
      "novels",
    ]);
    const fine = [{ str: "The first field" }];
    expect(joinLigatures(fine)).toBe(fine);
    expect(joinedLigatures("signifi cant fl aws")).toBe("significant flaws");
  });
});
