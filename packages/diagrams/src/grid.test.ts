import { beforeAll, describe, expect, it } from "vitest";
import {
  boxOfCell,
  cellAt,
  cellsOf,
  classKind,
  evened,
  fittedGrid,
  flipped,
  holdsText,
  inserted,
  keyOf,
  linesOf,
  mayChange,
  nearestCell,
  placedCell,
  reordered,
  TITLE_CELL,
  withCellText,
  withClassKind,
  withHeadings,
  withKey,
  withLineAt,
  without,
  withPart,
  withTitle,
  wordsIn,
} from "./grid";
import { newShape, ROW, textOf, type Gridded, type Run } from "./model";
import { readFontsFromDisk } from "./test-fonts";

beforeAll(readFontsFromDisk);

const run = (text: string): Run[] => (text ? [{ text }] : []);
const grid = (
  kind: "table" | "lanes" | "class" | "entity",
  width: number,
  height: number,
) => fittedGrid(newShape(kind, { x: 0, y: 0, width, height }) as Gridded);
const filled = (shape: Gridded, ...rows: string[][]) =>
  rows.reduce(
    (all, row, r) =>
      row.reduce(
        (one, text, column) => withCellText(one, { row: r, column }, run(text)),
        all,
      ),
    shape,
  );
const column = ({ grid: { cells } }: Gridded, at = 0) =>
  cells.map((row) => textOf(row[at]!));

describe("a table", () => {
  const table = filled(grid("table", 360, 90), ["", "A", "B"], ["x", "1", "2"]);

  it("starts with as many rows and columns as fit in it", () => {
    expect(table.grid.columns).toEqual([120, 120, 120]);
    expect(table.grid.rows).toEqual([30, 30, 30]);
    expect(cellsOf(table)).toHaveLength(9);
  });

  it("finds cells by their place", () => {
    expect(cellAt(table, { x: 130, y: 40 })).toEqual({ row: 1, column: 1 });
    expect(cellAt(table, { x: 361, y: 40 })).toBeNull();
    expect(nearestCell(table, { x: 500, y: 85 })).toEqual({ row: 2, column: 2 });
    expect(boxOfCell(table, { row: 1, column: 2 })).toEqual({
      x: 240,
      y: 30,
      width: 120,
      height: 30,
    });
  });

  it("makes a row higher for its text, and lower again", () => {
    const tight = withLineAt(table, "row", 2, 32);
    const high = withCellText(tight, { row: 1, column: 0 }, run("word ".repeat(12)));
    expect(high.grid.rows[1]).toBeGreaterThan(60);
    expect(high.height).toBe(high.grid.rows.reduce((all, row) => all + row, 0));
    expect(high.width).toBe(360);
    const low = withCellText(high, { row: 1, column: 0 }, run("x"));
    expect(low.grid.rows[1]).toBeLessThan(30);
  });

  it("adds, removes and moves rows and columns", () => {
    const more = inserted(table, "column", 1);
    expect(more.shape.width).toBe(480);
    expect(more.shape.grid.cells[0]!.map(textOf)).toEqual(["", "", "A", "B"]);
    expect([0, 1, 2].map(more.now)).toEqual([0, 2, 3]);
    const less = without(table, "row", 1)!;
    expect(column(less.shape)).toEqual(["", ""]);
    expect([0, 1, 2].map(less.now)).toEqual([0, null, 1]);
    expect(column(reordered(table, "row", 1, 2).shape)).toEqual(["", "", "x"]);
    const one = grid("table", 100, 30);
    expect(without(one, "row", 0)).toBeNull();
  });

  it("shares the width between two columns, and evens them", () => {
    const moved = withLineAt(table, "column", 1, 60);
    expect(moved.grid.columns).toEqual([60, 180, 120]);
    expect(withLineAt(table, "column", 1, 300).grid.columns).toEqual([216, 24, 120]);
    expect(evened(moved).grid.columns).toEqual([120, 120, 120]);
    expect(evened(withHeadings(moved, "side", true)).grid.columns).toEqual([
      60, 150, 150,
    ]);
  });

  it("has bold headings", () => {
    const side = withHeadings(table, "side", true);
    expect(side.grid.cells[1]![0]).toEqual([{ text: "x", bold: true }]);
    expect(withHeadings(side, "side", false).grid.cells[1]![0]).toEqual(run("x"));
  });

  it("gives its words row by row", () => {
    expect(wordsIn(table)).toBe("\tA\tB\nx\t1\t2");
  });
});

describe("lanes", () => {
  const lanes = filled(grid("lanes", 500, 240), ["One"], ["Two"]);

  const withName = (name: string) =>
    withCellText(lanes, { row: 0, column: 0 }, run(name));

  it("have text in their names only, written upwards", () => {
    expect(cellsOf(lanes)).toEqual([
      { row: 0, column: 0 },
      { row: 1, column: 0 },
    ]);
    expect(holdsText(lanes, { row: 0, column: 1 })).toBe(false);
    expect(placedCell(lanes, { row: 0, column: 0 }).turn).toBe(270);
  });

  it("are long enough for the words of their names", () => {
    const small = fittedGrid({ ...withName("Participant"), height: 40 });
    expect(placedCell(small, { row: 0, column: 0 }).lines).toHaveLength(1);
    expect(small.grid.columns[0]).toBe(lanes.grid.columns[0]);
  });

  it("go down, and back", () => {
    const down = flipped(lanes);
    expect(down.grid).toMatchObject({ side: false, head: true });
    expect(down.grid.cells[0]!.map(textOf)).toEqual(["One", "Two"]);
    expect(mayChange(down, "column")).toBe(true);
    expect(mayChange(down, "row")).toBe(false);
    expect(column(flipped(down))).toEqual(["One", "Two"]);
  });

  it("stay where they are under a title", () => {
    const titled = withTitle(lanes, true);
    expect(linesOf(titled).down).toEqual(linesOf(lanes).down);
    expect(cellsOf(titled)[0]).toEqual(TITLE_CELL);
    expect(withTitle(titled, false)).toEqual(lanes);
  });
});

describe("a class", () => {
  const named = withCellText(grid("class", 160, 120), TITLE_CELL, run("Task"));

  it("says what kind it is above its name", () => {
    expect(classKind(named)).toBe("class");
    const abstract = withClassKind(named, "abstract");
    expect(textOf(abstract.text)).toBe("«abstract»\nTask");
    expect(abstract.text.at(-1)!.italic).toBe(true);
    const other = withClassKind(abstract, "interface");
    expect(textOf(other.text)).toBe("«interface»\nTask");
    expect(withClassKind(other, "class").text).toEqual(named.text);
    expect(classKind({ ...named, text: run("«actor»\nTask") })).toBeUndefined();
  });

  it("hides its attributes with their text", () => {
    const full = withCellText(named, { row: 0, column: 0 }, run("name: string"));
    const less = withPart(full, 0, false);
    expect(less.grid.rows[0]).toBe(0);
    expect(cellsOf(less)).toEqual([TITLE_CELL, { row: 1, column: 0 }]);
    expect(wordsIn(less)).toBe("Task");
    expect(column(withPart(less, 0, true))).toEqual(["name: string", ""]);
  });

  it("is as wide as its longest line", () => {
    const wide = withCellText(
      named,
      { row: 1, column: 0 },
      run("+ aVeryLongNameForOneMethod(withArguments): string"),
    );
    expect(wide.width).toBeGreaterThan(250);
    expect(placedCell(wide, { row: 1, column: 0 }).lines).toHaveLength(1);
  });
});

describe("a table of a database", () => {
  const entity = filled(grid("entity", 216, 80), ["", "id", "integer"]);

  it("marks keys", () => {
    expect(keyOf(entity, 0)).toBe("");
    const primary = withKey(entity, 0, "PK");
    expect(keyOf(primary, 0)).toBe("PK");
    expect(primary.grid.cells[0]![1]).toEqual([{ text: "id", bold: true }]);
    const foreign = withKey(primary, 0, "FK");
    expect(foreign.grid.cells[0]![1]).toEqual(run("id"));
    expect(withKey(foreign, 0, "").grid.cells[0]![0]).toEqual([]);
    expect(keyOf(filled(entity, ["U1"]), 0)).toBeUndefined();
  });

  it("adds rows of one line, and no columns", () => {
    const { shape } = inserted(entity, "row", 2);
    expect(shape.grid.rows).toEqual([ROW, ROW, ROW]);
    expect(mayChange(entity, "column")).toBe(false);
  });
});
