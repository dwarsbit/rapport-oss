import { describe, expect, it } from "vitest";
import {
  candidatesIn,
  candidatesOn,
  gapsIn,
  passageAt,
  placeOf,
  readAnchor,
  readMarks,
  toCheck,
  writeAnchor,
  type Mark,
  type PageText,
  type PrintedScheme,
  type ReadOptions,
} from "./margins.js";

/**
 * Pages of 20 lines with these strings beside them: `{ 3: "514a" }` is beside line 3. A
 * string with a `<` before it is at the left.
 */
function pages(
  beside: Array<Record<number, string>>,
  words: string[] = [],
): PageText[] {
  return beside.map((marks, i) => ({
    page: i + 1,
    width: 400,
    height: 600,
    pieces: [
      // The edition's own page number, at the foot.
      { text: String(i + 7), x: 195, y: 560, width: 10, height: 10 },
      ...Array.from({ length: 20 }, (_, line) => {
        const y = 60 + line * 20;
        const mark = marks[line];
        return [
          {
            text: words[line] ?? "words of the text as it runs on",
            x: 60,
            y,
            width: 280,
            height: 10,
          },
          ...(mark
            ? [
                mark.startsWith("<")
                  ? { text: mark.slice(1), x: 20, y, width: 20, height: 8 }
                  : { text: mark, x: 355, y, width: 20, height: 8 },
              ]
            : []),
        ];
      }).flat(),
    ],
  }));
}

const read = (id: PrintedScheme, from: PageText[], options?: ReadOptions) =>
  readMarks(from.flatMap(candidatesOn), id, options);
const texts = (marks: Mark[]) => marks.map((m) => m.text).join(" ");
const line = (page: number, n: number) => ({ page, at: (60 + n * 20) / 600 });

describe("numbers beside the text", () => {
  it("makes lone letters whole, at either side", () => {
    const marks = read(
      "stephanus",
      pages([
        { 1: "514a", 6: "b", 9: "c", 15: "515a" },
        { 2: "<b", 8: "<c", 11: "<d", 14: "<e", 18: "<516a" },
      ]),
    );
    expect(texts(marks)).toBe("514a 514b 514c 515a 515b 515c 515d 515e 516a");
    expect(marks[1]).toMatchObject({ page: 1, read: "b", inline: false });
  });

  it("leaves out what doesn't fit the count", () => {
    const marks = read(
      "stephanus",
      pages([
        { 1: "514a", 4: "12", 6: "b", 9: "c", 12: "d", 15: "e", 17: "3" },
        { 2: "515a", 8: "b", 10: "*", 11: "c" },
      ]),
    );
    expect(texts(marks)).toBe("514a 514b 514c 514d 514e 515a 515b 515c");
  });

  it("keeps to where the work starts and ends", () => {
    const from = pages([{ 1: "5", 3: "10", 5: "15", 8: "327a", 12: "b", 15: "c" }]);
    const point = (at: number[]) => ({ group: "", at });
    expect(
      texts(
        read("stephanus", from, {
          range: { from: point([327, 1]), to: point([621, 4]) },
        }),
      ),
    ).toBe("327a 327b 327c");
  });

  it("knows Plutarch's sixth section", () => {
    const from = pages([
      { 1: "452F", 3: "453A", 5: "B", 7: "C", 9: "D", 11: "E", 13: "F", 15: "454A" },
      { 1: "B", 3: "C", 5: "D", 7: "E", 9: "F", 12: "455A" },
    ]);
    expect(texts(read("stephanus", from))).toMatch(/453e 453f 454a .* 454f 455a$/);
  });

  it("counts Bekker's lines on from their column", () => {
    const marks = read(
      "bekker",
      pages([{ 1: "1094a1", 5: "5", 9: "10", 13: "15", 17: "1094b1", 19: "5" }]),
    );
    expect(texts(marks)).toBe("1094a1 1094a5 1094a10 1094a15 1094b1 1094b5");
  });

  it("reads the pages of a volume, named or not", () => {
    const from = pages([{ 1: "4:421", 14: "4:422" }, { 6: "4:423" }]);
    expect(texts(read("akademie", from))).toBe("4:421 4:422 4:423");
    const bare = pages([{ 1: "421", 14: "422" }, { 6: "423" }]);
    expect(texts(read("akademie", bare, { volume: "4" }))).toBe("4:421 4:422 4:423");
    expect(read("akademie", bare)).toEqual([]);
    expect(texts(read("at", bare, { volume: "VII" }))).toBe(
      "AT VII 421 AT VII 422 AT VII 423",
    );
  });

  it("follows both editions of the first Critique", () => {
    const marks = read(
      "ab",
      pages([
        { 1: "Bxvi", 6: "Bxvii", 12: "B xviii" },
        { 1: "A50/B74", 8: "A51/B75", 14: "B76", 17: "A52" },
      ]),
    );
    expect(texts(marks)).toBe("Bxvi Bxvii Bxviii A50 B74 A51 B75 B76 A52");
    expect(passageAt(marks, "ab", line(2, 9), line(2, 10))).toBe("A51/B75");
    expect(passageAt(marks, "ab", line(1, 7), line(1, 8))).toBe("Bxvii");
  });

  it("reads both columns of a scan of two pages at once", () => {
    const [left, right] = pages([
      { 1: "<514a", 6: "<b", 9: "<c" },
      { 1: "d", 6: "e", 9: "515a" },
    ]);
    const spread: PageText = {
      page: 1,
      width: 800,
      height: 600,
      pieces: [...left.pieces, ...right.pieces.map((p) => ({ ...p, x: p.x + 400 }))],
    };
    const marks = read("stephanus", [spread]);
    expect(texts(marks)).toBe("514a 514b 514c 514d 514e 515a");
    expect(marks.map((m) => Math.floor(m.at))).toEqual([0, 0, 0, 1, 1, 1]);
  });

  it("finds nothing in a book without them", () => {
    expect(read("stephanus", pages([{ 3: "*" }, {}, { 5: "12" }]))).toEqual([]);
  });
});

describe("scans", () => {
  it("only trusts a page's letters when all were found", () => {
    const from = pages([
      { 0: "514a", 3: "b", 6: "c", 9: "d", 12: "e", 15: "515a", 18: "b" },
      { 3: "e", 9: "516a", 12: "h" },
    ]);
    const marks = read("stephanus", from, { scan: true });
    expect(texts(marks)).toBe("514a 514b 514c 514d 514e 515a 516a");
    expect(passageAt(marks, "stephanus", line(1, 4), line(1, 7))).toBe("514b–c");
    expect(passageAt(marks, "stephanus", line(1, 19), line(1, 19))).toBe("515");
  });

  it("reads digits that look like letters", () => {
    const from = pages([
      { 0: "5l4a", 3: "b", 6: "©", 9: "d", 12: "e", 15: "SI5a" },
      { 9: "516a" },
    ]);
    expect(texts(read("stephanus", from, { scan: true }))).toBe(
      "514a 514b 514c 514d 514e 515a 516a",
    );
  });
});

describe("numbers in brackets in the text", () => {
  const chapter =
    "[514a] And now, I said, let me show in a figure how far our nature is enlightened. " +
    "[514b] Above and behind them a fire is blazing.[1] And do you see? [514c] Men passing " +
    "along the wall. [515a] You have shown me a strange image.";
  const marks = readMarks(candidatesIn(chapter, 7), "stephanus");
  const at = (words: string) => ({
    page: 7,
    at: chapter.indexOf(words) / chapter.length,
  });

  it("finds them", () => {
    expect(texts(marks)).toBe("514a 514b 514c 515a");
  });

  it("says where a passage is", () => {
    expect(passageAt(marks, "stephanus", at("Above"), at("blazing"))).toBe("514b");
    expect(passageAt(marks, "stephanus", at("figure"), at("behind"))).toBe("514a–b");
  });
});

describe("places", () => {
  const marks = read(
    "stephanus",
    pages([
      { 1: "514a", 6: "b", 9: "c", 12: "d", 15: "e" },
      { 0: "515a", 4: "b", 10: "??", 13: "d", 16: "e" },
      { 0: "516a" },
    ]),
  );

  it("says nothing before the first number, or far past the last", () => {
    expect(passageAt(marks, "stephanus", line(1, 0), line(1, 3))).toBeNull();
    expect(passageAt(marks, "stephanus", line(6, 0), line(6, 3))).toBeNull();
  });

  it("starts a number on its own line", () => {
    expect(passageAt(marks, "stephanus", line(1, 6), line(1, 7))).toBe("514b");
    expect(passageAt(marks, "stephanus", line(1, 14), line(2, 1))).toBe("514d–515a");
  });

  it("gives the page alone where a number is missing", () => {
    expect(passageAt(marks, "stephanus", line(2, 5), line(2, 6))).toBe("515");
    expect(passageAt(marks, "stephanus", line(2, 14), line(2, 15))).toBe("515d");
  });

  it("gives Bekker's lines from the one before to the one after", () => {
    const bekker = read(
      "bekker",
      pages([{ 1: "1094a1", 5: "5", 9: "10", 13: "15", 17: "20" }, { 3: "1094b1" }]),
    );
    expect(passageAt(bekker, "bekker", line(1, 6), line(1, 7))).toBe("1094a5–10");
    // 25 to 35 aren't there: only the column is sure.
    expect(passageAt(bekker, "bekker", line(1, 18), line(1, 19))).toBe("1094a");
  });

  it("goes to a passage, or to the number before it", () => {
    expect(placeOf(marks, "stephanus", "514c")).toMatchObject({
      page: 1,
      text: "514c",
    });
    expect(placeOf(marks, "stephanus", "515c–d")).toMatchObject({ text: "515b" });
    expect(placeOf(marks, "stephanus", "621a")).toBeNull();
    expect(placeOf(marks, "stephanus", "327a")).toBeNull();
    expect(placeOf(marks, "stephanus", "cave")).toBeNull();
  });

  it("lists the numbers missing, with what stands there", () => {
    const from = pages([
      { 1: "514a", 6: "b", 9: "L", 12: "d", 15: "e" },
      { 0: "515a", 4: "b" },
    ]).flatMap(candidatesOn);
    const found = readMarks(from, "stephanus");
    const gaps = gapsIn(found, "stephanus", from);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({
      text: "514c",
      count: 1,
      candidate: { text: "L", page: 1 },
    });
    // Filled in, it counts.
    const filled = readMarks(from, "stephanus", {
      anchors: [{ ...gaps[0].candidate!, text: "514c" }],
    });
    expect(gapsIn(filled, "stephanus", from)).toEqual([]);
  });

  it("follows a number someone corrected", () => {
    const from = pages([
      { 1: "a", 6: "b", 9: "c", 12: "d", 15: "e" },
      { 0: "a", 4: "b" },
    ]).flatMap(candidatesOn);
    expect(readMarks(from, "stephanus")).toEqual([]);
    const marks = readMarks(from, "stephanus", {
      anchors: [{ text: "17b", ...line(1, 6) }],
    });
    expect(texts(marks)).toBe("17b 17c 17d 17e 18a 18b");
  });

  it("picks two to check, far apart", () => {
    const [first, last] = toCheck(marks);
    expect(first.page).toBe(1);
    expect(last.page).toBeGreaterThan(1);
  });
});

describe("a number as an item keeps it", () => {
  it("goes out and back", () => {
    const text = writeAnchor({ text: "A51/B75", page: 223, at: 0.123456 });
    expect(text).toBe("A51/B75 @ 223:0.1235");
    expect(readAnchor(text)).toEqual({ text: "A51/B75", page: 223, at: 0.1235 });
    expect(readAnchor("514a")).toBeNull();
  });
});
