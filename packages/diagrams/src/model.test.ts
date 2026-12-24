import { describe, expect, it } from "vitest";
import {
  EMPTY,
  fromJson,
  newArrow,
  NewerFormat,
  newShape,
  readText,
  textOf,
  tidyText,
  toJson,
  VERSION,
  whole,
} from "./model";
import { studyDesign } from "./samples";

describe("the file format", () => {
  it("gives back the drawing it was given", () => {
    const drawing = studyDesign();
    expect(fromJson(toJson(drawing))).toEqual(drawing);
    expect(fromJson(toJson(EMPTY))).toEqual(EMPTY);
  });

  it("writes only what isn't as usual", () => {
    const shape = newShape("ellipse", { x: 1.23456, y: 0, width: 9, height: 9 });
    expect(JSON.parse(toJson({ items: [shape] }))).toEqual({
      version: 1,
      items: [{ x: 1.23, y: 0, width: 9, height: 9, kind: "ellipse", id: shape.id }],
    });
  });

  it("asks for a newer app only when a drawing has what older ones can't show", () => {
    const box = { x: 0, y: 0, width: 90, height: 40 };
    const text = [
      { text: "R", italic: true },
      { text: "2", small: "up" as const },
    ];
    const drawing = { items: [newShape("rounded", box, { text })] };
    const json = toJson(drawing);
    expect(JSON.parse(json)).toMatchObject({ version: 2, items: [{ text }] });
    expect(fromJson(json)).toEqual(drawing);
    expect(fromJson(json.replace('"up"', '"over"'))!.items[0]!.text[1]).toEqual({
      text: "2",
    });
  });

  it("leaves out what isn't as the format says", () => {
    const box = { x: 0, y: 0, width: 10, height: 10 };
    const read = fromJson(
      JSON.stringify({
        version: 1,
        items: [
          null,
          { id: "a", kind: "star", ...box },
          { id: "b", kind: "rectangle", ...box, width: -1 },
          { id: "c<", kind: "rectangle", ...box },
          {
            id: "d",
            kind: "rectangle",
            ...box,
            color: { fill: "url(x)", line: "red" },
            size: 1e9,
            font: "comic",
            text: ["one", { text: "\u0000two", bold: "yes" }, 3],
          },
          { id: "d", kind: "ellipse", ...box },
          { id: "e", kind: "arrow", from: { shape: "d" }, to: { shape: "gone" } },
          { id: "f", kind: "arrow", from: { shape: "d", at: 4 }, to: { x: 1, y: "2" } },
          { id: "g", kind: "arrow", from: { shape: "d" }, to: { x: 1, y: 2 } },
        ],
      }),
    )!;
    expect(read.items.map(({ id }) => id)).toEqual(["d", "g"]);
    expect(read.items[0]).toMatchObject({
      color: "white",
      size: 14,
      font: "sans",
      text: [{ text: "onetwo" }],
    });
  });

  it("knows what isn't a drawing, and what is too new", () => {
    for (const other of ["", "{", "[]", '{"items":[]}', '{"version":1}'])
      expect(fromJson(other)).toBeNull();
    expect(() => fromJson(`{"version":${VERSION + 1},"items":[]}`)).toThrow(
      NewerFormat,
    );
  });
});

it("drops arrows whose shape is gone", () => {
  const shape = newShape("text", { x: 0, y: 0, width: 1, height: 1 });
  const arrow = newArrow({ shape: shape.id }, { x: 5, y: 5 });
  expect(whole({ items: [shape, arrow] }).items).toHaveLength(2);
  expect(whole({ items: [arrow] }).items).toHaveLength(0);
});

it("joins text of the same style", () => {
  const runs = tidyText([
    { text: "a\r\n" },
    { text: "b", bold: false },
    { text: "" },
    { text: "c", bold: true },
  ]);
  expect(runs).toEqual([{ text: "a\nb" }, { text: "c", bold: true }]);
  expect(textOf(runs)).toBe("a\nbc");
});

it("keeps formulas apart, on one line and without a style", () => {
  const runs = tidyText([
    { text: "a" },
    { text: "", formula: " x\n^2 ", bold: true },
    { text: "", formula: "  " },
    { text: "b" },
  ]);
  expect(runs).toEqual([{ text: "a" }, { text: "", formula: "x ^2" }, { text: "b" }]);
  expect(textOf(runs)).toBe("a$x ^2$b");
  expect(readText(["d = ", { formula: "\\bar{x}" }, { formula: 3 }])).toEqual([
    { text: "d = " },
    { text: "", formula: "\\bar{x}" },
  ]);
});
