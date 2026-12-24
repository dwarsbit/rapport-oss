import { describe, expect, it } from "vitest";
import {
  EMPTY,
  fromJson,
  newArrow,
  NewerFormat,
  newShape,
  readText,
  DRAWN_KINDS,
  textOf,
  tidyText,
  toJson,
  VERSION,
  whole,
  type Item,
  type Shape,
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

  it("asks for version 4 for its shapes, line ends and turns", () => {
    const box = { x: 0, y: 0, width: 216, height: 132 };
    const version = (...items: Item[]) => JSON.parse(toJson({ items })).version;
    const from = { x: 0, y: 0 };
    expect(version(newShape("rectangle", box), newArrow(from, { x: 9, y: 9 }))).toBe(1);
    expect(version(newShape("cloud", box))).toBe(4);
    expect(version(newShape("rectangle", box, { turn: 90 }))).toBe(4);
    expect(version(newArrow(from, { x: 9, y: 9 }, { endHead: "triangle" }))).toBe(4);
    const items = DRAWN_KINDS.map((kind) => newShape(kind, box));
    expect(fromJson(toJson({ items }))).toEqual({ items });
  });

  it("writes only what isn't as usual of rows and columns", () => {
    const table = newShape("table", { x: 0, y: 0, width: 240, height: 60 });
    const { grid, ...written } = JSON.parse(toJson({ items: [table] })).items[0];
    expect(grid).toEqual({
      columns: [120, 120],
      rows: [30, 30],
      cells: [
        ["", ""],
        ["", ""],
      ],
      head: true,
      aligns: ["left", "center"],
    });
    expect(written).toMatchObject({ kind: "table", width: 240 });
  });

  it("reads rows and columns that fit together only", () => {
    const box = { x: 0, y: 0, width: 200, height: 60, id: "a" };
    const read = (kind: string, grid?: unknown) => {
      const json = JSON.stringify({ version: 3, items: [{ ...box, kind, grid }] });
      return fromJson(json)!.items[0] as Shape | undefined;
    };
    const cells = [["a"], ["b", "c", "d"]];
    const table = read("table", { columns: [50, 150], rows: [20, 40], cells })!;
    expect(table.grid!.cells.map((row) => row.map(textOf))).toEqual([
      ["a", ""],
      ["b", "c"],
    ]);
    // Without rows of its own it gets the usual ones.
    expect(read("table")!.grid!.columns).toHaveLength(2);
    expect(
      read("entity", { columns: [200], rows: [30], cells })!.grid!.columns,
    ).toHaveLength(3);
    expect(
      read("rectangle", { columns: [200], rows: [60], cells })!.grid,
    ).toBeUndefined();
  });

  it("keeps an arrow on a row that is there", () => {
    const entity = newShape("entity", { x: 0, y: 0, width: 216, height: 80 });
    const to = { x: 400, y: 0 };
    const [there, gone] = [1, 2].map((row) => newArrow({ shape: entity.id, row }, to));
    const { items } = fromJson(toJson({ items: [entity, there!, gone!] }))!;
    expect(items[1]).toMatchObject({ from: { shape: entity.id, row: 1 } });
    expect(items[2]).toMatchObject({ from: { shape: entity.id } });
    expect(items[2]).not.toHaveProperty("from.row");
  });

  it("reads turns and text only for shapes that have them", () => {
    const box = { x: 0, y: 0, width: 90, height: 40, text: "a" };
    const items = [
      { id: "a", kind: "triangle", ...box, turn: 90 },
      { id: "b", kind: "triangle", ...box, turn: 45 },
      { id: "c", kind: "lifeline", ...box, turn: 90 },
      { id: "d", kind: "bar", ...box },
    ];
    const read = fromJson(JSON.stringify({ version: 3, items }))!.items as Shape[];
    expect(read.map(({ turn }) => turn)).toEqual([90, ...Array(3).fill(undefined)]);
    expect(read[3]!.text).toEqual([]);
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
