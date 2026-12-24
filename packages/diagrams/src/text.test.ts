import { expect, it } from "vitest";
import { layOut, sizeOf, type Line } from "./text";

const words = (lines: Line[]) =>
  lines.map(({ pieces }) => pieces.map(({ text }) => text).join(""));

it("breaks between words, and inside one that is too long", () => {
  const lay = (text: string, most: number) =>
    words(layOut([{ text }], "sans", 14, most));
  expect(lay("Recall and transfer", 80)).toEqual(["Recall and", "transfer"]);
  expect(lay("Recall and transfer", 500)).toEqual(["Recall and transfer"]);
  expect(lay("one\n\ntwo ", 500)).toEqual(["one", "", "two"]);
  expect(lay("Donaudampfschiff", 50).join("")).toBe("Donaudampfschiff");
  expect(lay("Donaudampfschiff", 50).length).toBeGreaterThan(1);
  expect(lay("pre-registered", 40)).toEqual(["pre-", "regist", "ered"]);
  expect(lay("研究设计", 30)).toEqual(["研究", "设计"]);
});

it("keeps spaces at the start of a line someone started", () => {
  const lay = (text: string) => words(layOut([{ text }], "mono", 10, 32));
  expect(lay("a\n  b")).toEqual(["a", "  b"]);
  expect(lay("abcde fgh")).toEqual(["abcde", "fgh"]);
});

it("makes small letters smaller, on the same line", () => {
  const size = (small?: "up" | "down") =>
    layOut([{ text: "x" }, { text: "2", ...(small ? { small } : {}) }], "sans", 20)[0]!;
  const [plain, raised] = [size(), size("up")];
  expect(plain.pieces).toHaveLength(1);
  expect(raised.pieces.map(({ text, small }) => [text, small])).toEqual([
    ["x", undefined],
    ["2", "up"],
  ]);
  const [x, two] = raised.pieces;
  expect(two!.width).toBeCloseTo((plain.width - x!.width) * 0.7);
  expect(raised.width).toBeCloseTo(x!.width + two!.width);
});

it("finds a font for every sign", () => {
  const [line] = layOut(
    [{ text: "η² ≤ " }, { text: "p", italic: true }, { text: "∈研" }],
    "sans",
    10,
  );
  expect(line!.pieces.map(({ text, face, style }) => [text, face, style])).toEqual([
    ["η", "more", "regular"],
    ["² ≤ ", "sans", "regular"],
    ["p", "sans", "italic"],
    ["∈", "signs", "regular"],
    ["研", null, "regular"],
  ]);
  expect(sizeOf([line!, line!]).height).toBe(28);
});
