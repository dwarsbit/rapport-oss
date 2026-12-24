import { distance, holds, middle } from "./geometry";
import {
  NAMES,
  ROW,
  textOf,
  tidyText,
  TITLE,
  type Align,
  type Box,
  type Grid,
  type Gridded,
  type Point,
  type Run,
  type Shape,
} from "./model";
import { layOut, lineHeight, sizeOf, type Line } from "./text";

/** Shapes with rows and columns: where their cells are, and what changes them. */

/** A place for text in such a shape. Row -1 is the title above the rows. */
export interface Cell {
  row: number;
  column: number;
}
export const TITLE_CELL: Cell = { row: -1, column: 0 };
export const sameCell = (one: Cell | null, other: Cell | null): boolean =>
  one?.row === other?.row && one?.column === other?.column;

const sum = (sizes: readonly number[]) => sizes.reduce((all, size) => all + size, 0);
/** Where parts of these sizes start, and where the last one ends. */
const placesOf = (from: number, sizes: readonly number[]): number[] => {
  const places = [from];
  for (const size of sizes) places.push(places.at(-1)! + size);
  return places;
};

/** Where the lines between the columns and the rows are, with the outer ones. */
export const linesOf = ({ x, y, grid }: Gridded) => ({
  across: placesOf(x, grid.columns),
  down: placesOf(y + grid.title, grid.rows),
});

/** Between a cell's edge and its text: at the sides, and above and under it. */
const BESIDE = 10;
const above = ({ kind }: Shape) => (kind === "class" ? 7 : 4);
/** The same for a title, and for the name of a lane. */
const AROUND = 5;

/** Lanes go across the sheet with their names at the left, or down with their names on top. */
export const goesAcross = ({ kind, grid }: Gridded): boolean =>
  kind === "lanes" && grid.side;
/** The way rows are added to it: only lanes that go down get more columns instead. */
export const growsBy = (shape: Gridded): Axis =>
  shape.kind === "lanes" && !shape.grid.side ? "column" : "row";
export type Axis = "row" | "column";

export const isHeading = ({ grid }: Gridded, { row, column }: Cell): boolean =>
  row < 0 || (grid.head && row === 0) || (grid.side && column === 0);

/** Whether a cell is there and has text: in a lane, only its name does. */
export function holdsText(shape: Gridded, cell: Cell): boolean {
  const { kind, grid } = shape;
  if (cell.row < 0) return grid.title > 0 && cell.column === 0;
  const there = (grid.rows[cell.row] ?? 0) > 0 && cell.column < grid.columns.length;
  return there && (kind !== "lanes" || isHeading(shape, cell));
}

/** All cells with a text, in reading order. */
export function cellsOf(shape: Gridded): Cell[] {
  const { rows, columns } = shape.grid;
  return [
    TITLE_CELL,
    ...rows.flatMap((_, row) => columns.map((_, column) => ({ row, column }))),
  ].filter((cell) => holdsText(shape, cell));
}

export function boxOfCell(shape: Gridded, { row, column }: Cell): Box {
  const { x, y, width, grid } = shape;
  if (row < 0) return { x, y, width, height: grid.title };
  const { across, down } = linesOf(shape);
  return {
    x: across[column]!,
    y: down[row]!,
    width: grid.columns[column]!,
    height: grid.rows[row]!,
  };
}

/** The row or column a place is in. A hidden row starts and ends at the same place. */
const partAt = (places: readonly number[], at: number): number =>
  Math.max(
    0,
    places.findLastIndex((from, i) => at >= from && (places[i + 1] ?? from) > from),
  );
/** The cell at a place; null beside the shape. */
export function cellAt(shape: Gridded, { x, y }: Point): Cell | null {
  if (!holds(shape, { x, y })) return null;
  const { across, down } = linesOf(shape);
  if (y < down[0]!) return TITLE_CELL;
  return { row: partAt(down, y), column: partAt(across, x) };
}

/** The cell to type in that is nearest to a place. */
export function nearestCell(shape: Gridded, at: Point): Cell {
  const own = cellAt(shape, at);
  if (own && holdsText(shape, own)) return own;
  const off = (cell: Cell) => distance(middle(boxOfCell(shape, cell)), at);
  return cellsOf(shape).reduce((best, cell) => (off(cell) < off(best) ? cell : best));
}

/* ---------- Text ---------- */

export const textAt = (
  { text, grid }: Gridded,
  { row, column }: Cell,
): readonly Run[] => (row < 0 ? text : (grid.cells[row]?.[column] ?? []));

/** How its text looks when someone starts typing in an empty cell. */
export function looksOf(
  shape: Gridded,
  cell: Cell,
): { bold: boolean; italic: boolean } {
  const fields = shape.kind === "entity" && cell.row >= 0;
  const key = fields && cell.column === 0;
  const main = fields && cell.column === 1 && isKey(shape, cell.row);
  return {
    bold: isHeading(shape, cell) || key || main,
    italic: fields && cell.column === 2,
  };
}
/** Whether a row of a database's table is its primary key. */
export const isKey = ({ grid }: Gridded, row: number): boolean =>
  (grid.cells[row]?.[0] ?? []).some(({ text }) => /\bPK\b/i.test(text));

export interface PlacedCell {
  lines: Line[];
  /** The room of its lines: as wide as they may be, and as high as they are. */
  box: Box;
  align: Align;
  /** Written upwards: the box still has to turn around the cell's middle. */
  turn?: 270;
  around: Point;
}

/** The text of a cell in lines, and where its block is. */
export function placedCell(shape: Gridded, cell: Cell): PlacedCell {
  const { kind, grid, font, size } = shape;
  const text = textAt(shape, cell);
  const own = boxOfCell(shape, cell);
  const around = middle(own);
  const upright = goesAcross(shape) && cell.row >= 0;
  const width = Math.max(2, (upright ? own.height : own.width) - 2 * BESIDE);
  const lines = text.length ? layOut(text, font, size, width) : [];
  const height = lines.length ? sizeOf(lines).height : lineHeight(size);
  // The rows of a class are lists: they start at the top, however high the row is.
  const top =
    kind === "class" && cell.row >= 0 ? own.y + above(shape) : around.y - height / 2;
  const align =
    kind === "lanes" || (kind === "class" && cell.row < 0)
      ? "center"
      : cell.row < 0
        ? "left"
        : (grid.aligns[cell.column] ?? "left");
  return {
    lines,
    box: { x: around.x - width / 2, y: top, width, height },
    align,
    around,
    ...(upright ? { turn: 270 } : {}),
  };
}

/* ---------- Sizes ---------- */

const LEAST_COLUMN = 24;
/** The least height of a lane, or its width when it goes down. */
const LEAST_LANE = 40;

/** How high a text is in a width, with the room around it. */
const highOf = (
  shape: Gridded,
  text: readonly Run[],
  width: number,
  around: number,
) => {
  const { font, size } = shape;
  const room = Math.max(2, width - 2 * BESIDE);
  const height = text.length
    ? sizeOf(layOut(text, font, size, room)).height
    : lineHeight(size);
  return Math.ceil(height + 2 * around);
};

/** How long a lane's name takes: its words don't break. */
const leastLane = ({ font, size }: Shape, name: readonly Run[]): number =>
  Math.max(
    LEAST_LANE,
    ...textOf(name)
      .split(/\s+/)
      .map((text) => sizeOf(layOut([{ text, bold: true }], font, size, Infinity)).width)
      .map((width) => Math.ceil(width) + 1 + 2 * BESIDE),
  );

/** How high a row has to be for its texts. */
function leastRow(shape: Gridded, row: number): number {
  const { kind, grid } = shape;
  if (kind === "lanes" && grid.side) return leastLane(shape, grid.cells[row]![0]!);
  if (kind === "lanes" && row > 0) return LEAST_LANE;
  return Math.max(
    ...grid.columns.map((width, column) =>
      highOf(shape, grid.cells[row]![column]!, width, above(shape)),
    ),
  );
}
const leastTitle = (shape: Gridded): number =>
  Math.max(
    shape.kind === "class" ? 32 : TITLE,
    highOf(shape, shape.text, shape.width, AROUND),
  );

/** Names in a program or a database don't wrap: their columns are as wide as they are. */
const MOST_NAME = 400;
function leastColumn(shape: Gridded, column: number): number {
  const { kind, grid, font, size, text } = shape;
  if (kind === "lanes")
    return grid.side ? LEAST_LANE : leastLane(shape, grid.cells[0]![column]!);
  if (kind === "table") return LEAST_COLUMN;
  const texts = grid.cells.map((row) => row[column]!);
  const wide = (one: readonly Run[]) =>
    one.length ? Math.ceil(sizeOf(layOut(one, font, size, Infinity)).width) + 1 : 0;
  // The last column has the rest of the title's room.
  const last = column === grid.columns.length - 1;
  const others = sum(grid.columns.slice(0, column));
  return Math.min(
    MOST_NAME,
    Math.max(
      LEAST_COLUMN,
      ...texts.map((one) => wide(one) + 2 * BESIDE),
      last ? wide(text) + 2 * BESIDE - others : 0,
    ),
  );
}

/** Makes sizes add up to a length. The first `kept` stay as they are. */
function stretched(
  sizes: readonly number[],
  length: number,
  least: number,
  kept = 0,
): readonly number[] {
  if (Math.abs(sum(sizes) - length) < 0.01) return sizes;
  const fixed = sizes.slice(0, kept);
  const rest = sizes.slice(kept);
  const by = (length - sum(fixed)) / (sum(rest) || 1);
  return [...fixed, ...rest.map((size) => (size ? Math.max(least, size * by) : 0))];
}

/** The shape with its rows and columns filling its box, and each row high enough for its text. */
export function fittedGrid(shape: Gridded): Gridded {
  const { kind, grid } = shape;
  const across = goesAcross(shape);
  const columns = stretched(grid.columns, shape.width, 4, across ? 1 : 0).map(
    (width, column) =>
      across && !column ? width : Math.max(width, leastColumn(shape, column)),
  );
  let next: Gridded = {
    ...shape,
    width: sum(columns),
    grid: {
      ...grid,
      columns,
      // The names of lanes keep their height.
      rows: stretched(
        grid.rows,
        Math.max(1, shape.height - grid.title),
        4,
        kind === "lanes" && !across ? 1 : 0,
      ),
    },
  };
  if (across) {
    // Names that need more lines make their column wider.
    const names = Math.max(
      ...grid.cells.map(([name], row) =>
        highOf(
          next,
          name!,
          Math.max(next.grid.rows[row]!, leastRow(next, row)),
          AROUND,
        ),
      ),
    );
    if (names > columns[0]!)
      next = {
        ...next,
        width: next.width + names - columns[0]!,
        grid: { ...next.grid, columns: [names, ...columns.slice(1)] },
      };
  }
  const title = grid.title ? Math.max(grid.title, leastTitle(next)) : 0;
  const rows = next.grid.rows.map((height, row) =>
    height ? Math.max(height, leastRow(next, row)) : 0,
  );
  return { ...next, height: title + sum(rows), grid: { ...next.grid, title, rows } };
}

/** With other sizes: the box follows. */
export const resizedGrid = (shape: Gridded, grid: Partial<Grid>): Gridded => {
  const next = { ...shape.grid, ...grid };
  return fittedGrid({
    ...shape,
    grid: next,
    width: sum(next.columns),
    height: next.title + sum(next.rows),
  });
};

/** With another text in a cell. A row that was only as high as its text stays so. */
export function withCellText(shape: Gridded, cell: Cell, text: Run[]): Gridded {
  const { row, column } = cell;
  if (row < 0) {
    const tight = shape.grid.title <= leastTitle(shape) + 0.5;
    const next = { ...shape, text };
    return resizedGrid(next, tight ? { title: leastTitle(next) } : {});
  }
  const { grid } = shape;
  const cells = grid.cells.map((all, r) =>
    r === row ? all.map((old, c) => (c === column ? text : old)) : all,
  );
  const next: Gridded = { ...shape, grid: { ...grid, cells } };
  // Fitting makes the row as high as it has to be, once its columns are wide enough.
  const tight = shape.kind !== "lanes" && grid.rows[row]! <= leastRow(shape, row) + 0.5;
  return resizedGrid(
    next,
    tight ? { rows: grid.rows.map((height, r) => (r === row ? 1 : height)) } : {},
  );
}

/**
 * With the line before a row or column somewhere else. Columns of a table share the room they
 * have; rows and lanes get more.
 */
export function withLineAt(
  shape: Gridded,
  axis: Axis,
  line: number,
  at: number,
): Gridded {
  const { kind, grid } = shape;
  const { across, down } = linesOf(shape);
  const sizes = axis === "row" ? grid.rows : grid.columns;
  const size = at - (axis === "row" ? down : across)[line - 1]!;
  const shares = axis === "column" && (kind !== "lanes" || grid.side);
  const both = sizes[line - 1]! + sizes[line]!;
  const least = kind === "lanes" ? NAMES : LEAST_COLUMN;
  const first = shares
    ? Math.min(both - least, Math.max(least, size))
    : Math.max(axis === "row" ? 4 : LEAST_LANE, size);
  const next = sizes.map((old, i) =>
    i === line - 1 ? first : i === line && shares ? both - first : old,
  );
  return resizedGrid(shape, axis === "row" ? { rows: next } : { columns: next });
}

/** Columns of one width; a first one with headings keeps its own. */
export function evened(shape: Gridded): Gridded {
  const { columns, side } = shape.grid;
  const kept = side ? 1 : 0;
  const rest = columns.slice(kept);
  return resizedGrid(shape, {
    columns: [...columns.slice(0, kept), ...rest.map(() => sum(rest) / rest.length)],
  });
}

const bolded = (text: readonly Run[], bold: boolean): Run[] =>
  tidyText(
    text.map(({ bold: _, ...run }) => (bold && !run.formula ? { ...run, bold } : run)),
  );

/** With headings in the first row or column, or without. Headings are bold. */
export function withHeadings(
  shape: Gridded,
  which: "head" | "side",
  on: boolean,
): Gridded {
  const grid: Grid = { ...shape.grid, [which]: on };
  const next = { ...shape, grid };
  const cells = grid.cells.map((row, r) =>
    row.map((text, c) =>
      (which === "head" ? r : c) === 0
        ? bolded(text, isHeading(next, { row: r, column: c }))
        : text,
    ),
  );
  return resizedGrid(next, { cells });
}

/** With a title above the rows, or without. The rows stay where they are. */
export function withTitle(shape: Gridded, on: boolean): Gridded {
  if (on === shape.grid.title > 0) return shape;
  const next = resizedGrid(on ? shape : { ...shape, text: [] }, {
    title: on ? TITLE : 0,
  });
  return { ...next, y: shape.y + shape.grid.title - next.grid.title };
}

/** Shows or hides a part of a class: 0 for its attributes, 1 for its methods. */
export const withPart = (shape: Gridded, part: number, on: boolean): Gridded =>
  resizedGrid(shape, {
    rows: shape.grid.rows.map((height, row) =>
      row === part ? (on ? Math.max(1, height) : 0) : height,
    ),
  });

export const KEYS = ["", "PK", "FK"] as const;
export type Key = (typeof KEYS)[number];
export const keyOf = ({ grid }: Gridded, row: number): Key | undefined =>
  KEYS.find(
    (key) =>
      key ===
      textOf(grid.cells[row]?.[0] ?? [])
        .trim()
        .toUpperCase(),
  );
/** Says which key a field of a database's table is. The name of a primary key is bold. */
export function withKey(shape: Gridded, row: number, key: Key): Gridded {
  const name = shape.grid.cells[row]![1]!;
  const text = key ? [{ text: key, bold: true }] : [];
  return withCellText(
    withCellText(shape, { row, column: 0 }, text),
    { row, column: 1 },
    bolded(name, key === "PK"),
  );
}

/* ---------- Classes ---------- */

export const CLASS_KINDS = ["class", "abstract", "interface", "enumeration"] as const;
export type ClassKind = (typeof CLASS_KINDS)[number];

/** What stands above a class's name, such as «interface». */
const ABOVE_NAME = /^\s*«([^»\n]*)»[^\S\n]*\n?/;
export function classKind({ text }: Shape): ClassKind | undefined {
  const [, said] = ABOVE_NAME.exec(textOf(text)) ?? [];
  if (said === undefined) return "class";
  return CLASS_KINDS.find((kind) => kind === said.trim());
}
export function withClassKind(shape: Gridded, kind: ClassKind): Gridded {
  let left = ABOVE_NAME.exec(textOf(shape.text))?.[0].length ?? 0;
  const name = shape.text.flatMap((run): Run[] => {
    const cut = Math.min(left, run.text.length);
    left -= cut;
    const text = run.text.slice(cut);
    if (!text && !run.formula) return [];
    const { italic: _, ...plain } = run;
    return [{ ...plain, text, ...(kind === "abstract" ? { italic: true } : {}) }];
  });
  const text = tidyText(kind === "class" ? name : [{ text: `«${kind}»\n` }, ...name]);
  return withCellText(shape, TITLE_CELL, text);
}

/* ---------- Adding, removing and moving rows and columns ---------- */

/** Whether rows, or columns, can be added and taken away. */
export const mayChange = (shape: Gridded, axis: Axis): boolean =>
  shape.kind === "table" ||
  (shape.kind === "entity" && axis === "row") ||
  (shape.kind === "lanes" && axis === growsBy(shape));
/** The first one that can move, or have another put before it: headings stay first. */
export const firstOf = ({ kind, grid }: Gridded, axis: Axis): number =>
  kind === "table" && (axis === "row" ? grid.head : grid.side) ? 1 : 0;

/** Rebuilds a grid from its old rows or columns by their numbers; null is a new, empty one. */
function rebuilt(
  shape: Gridded,
  axis: Axis,
  order: readonly (number | null)[],
  size = 0,
): Gridded {
  const { grid } = shape;
  const sizes = (axis === "row" ? grid.rows : grid.columns) as readonly number[];
  const next = order.map((old) => (old === null ? size : sizes[old]!));
  if (axis === "row") {
    const empty = () => grid.columns.map((): Run[] => []);
    const cells = order.map((old) => (old === null ? empty() : grid.cells[old]!));
    return resizedGrid(shape, { rows: next, cells });
  }
  const cells = grid.cells.map((row) =>
    order.map((old): Run[] => (old === null ? [] : row[old]!)),
  );
  const aligns = order.map((old, i) =>
    old === null
      ? (grid.aligns[order[i - 1] ?? order[i + 1] ?? 0] ?? "left")
      : grid.aligns[old]!,
  );
  return resizedGrid(shape, { columns: next, cells, aligns });
}

/** A changed shape, and which row or column each old one is now; null for one that is gone. */
export interface Changed {
  shape: Gridded;
  now: (old: number) => number | null;
}
const changedTo = (
  shape: Gridded,
  axis: Axis,
  order: readonly (number | null)[],
  size?: number,
): Changed => ({
  shape: rebuilt(shape, axis, order, size),
  now: (old) => {
    const at = order.indexOf(old);
    return at < 0 ? null : at;
  },
});
const countOf = ({ grid }: Gridded, axis: Axis) =>
  axis === "row" ? grid.rows.length : grid.columns.length;
const numbers = (count: number) => Array.from({ length: count }, (_, i) => i);

/** An empty row or column before the one at `at`, or after the last one. */
export function inserted(shape: Gridded, axis: Axis, at: number): Changed {
  const { kind, grid } = shape;
  const order: (number | null)[] = numbers(countOf(shape, axis));
  order.splice(at, 0, null);
  const sizes = axis === "row" ? grid.rows : grid.columns;
  const near = sizes[Math.max(0, at - 1)] ?? ROW;
  // A new row is as high as one line; a lane or a column is like the one before it.
  const size =
    kind === "lanes" || axis === "column"
      ? near
      : Math.min(...grid.rows.slice(grid.head ? 1 : 0), near);
  return changedTo(shape, axis, order, size);
}
/** Without a row or column. The last one stays. */
export const without = (shape: Gridded, axis: Axis, at: number): Changed | null => {
  const count = countOf(shape, axis);
  if (count < 2) return null;
  return changedTo(
    shape,
    axis,
    numbers(count).filter((old) => old !== at),
  );
};
/** A row or column moved to another place, the others making room. */
export function reordered(
  shape: Gridded,
  axis: Axis,
  from: number,
  to: number,
): Changed {
  const order = numbers(countOf(shape, axis));
  order.splice(to, 0, ...order.splice(from, 1));
  return changedTo(shape, axis, order);
}

/** Lanes the other way around: across, or down. */
export function flipped(shape: Gridded): Gridded {
  const { grid } = shape;
  const { side, head, title } = grid;
  const names = side ? grid.cells.map((row) => row[0]!) : grid.cells[0]!;
  const count = names.length;
  const [length, breadth] = side
    ? [grid.columns[1]!, sum(grid.rows)]
    : [grid.rows[1]!, sum(grid.columns)];
  const each = numbers(count).map(() => breadth / count);
  const next: Grid = side
    ? {
        ...grid,
        columns: each,
        rows: [TITLE, length],
        cells: [names, names.map(() => [])],
        aligns: names.map(() => "left"),
      }
    : {
        ...grid,
        columns: [NAMES, length],
        rows: each,
        cells: names.map((name) => [name, []]),
        aligns: ["left", "left"],
      };
  return resizedGrid(shape, { ...next, title, side: head, head: side });
}

/** Its words, for the clipboard and a screen reader: a line for each row. */
export const wordsIn = ({ text, grid }: Gridded): string =>
  [
    textOf(text),
    ...grid.cells.map((row, i) => (grid.rows[i] ? row.map(textOf).join("\t") : "")),
  ]
    .filter((line) => line.trim())
    .join("\n");
