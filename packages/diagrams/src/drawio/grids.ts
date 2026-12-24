import {
  newShape,
  textOf,
  tidyText,
  TITLE,
  type Align,
  type Box,
  type Color,
  type Grid,
  type Gridded,
  type Run,
  type Shape,
} from "../model";
import { fittedGrid } from "../grid";
import { number, type Cell, type Style } from "./cells";
import { readLabel } from "./label";
import { fontOf, isPicture, kindName, paintFor, readColor } from "./look";

/**
 * Their tables, lanes, classes and tables of a database: many cells in each other, which are one
 * shape of ours. What doesn't fit in ours is left to be drawn cell by cell.
 */

export interface FoundGrid {
  shape: Gridded;
  /** A title above a table, which ours doesn't have. */
  title?: Shape;
  /** The cells that are a part of it now, with the row an arrow to them ends on. */
  parts: ReadonlyMap<Cell, number | null>;
  /** Some of its text lost its look, it has a link, or its title is no longer on its side. */
  plainer: boolean;
  link: boolean;
  turned: boolean;
}

/** What a cell holds, but for arrows. */
type Holds = (cell: Cell) => Cell[];
type Look = Partial<Shape>;

/** Sizes in a file are rounded: this far from each other is the same place. */
const NEAR = 2;
const near = (one: number, other: number) => Math.abs(one - other) <= NEAR;
const sum = (sizes: readonly number[]) => sizes.reduce((all, size) => all + size, 0);
const boxIn = ({ geometry }: Cell): Box =>
  geometry ?? { x: 0, y: 0, width: 0, height: 0 };

const isStack = (style: Style) => style.get("childLayout") === "stackLayout";
const isUpright = (style: Style) => style.get("horizontal") === "0";
const isSwimlane = ({ style }: Cell) => kindName(style) === "swimlane";
const titleOf = ({ style }: Cell, usual = 23) =>
  Math.max(0, number(style.get("startSize"), usual));

/** Reads labels, and remembers what was lost on the way. */
class Labels {
  plainer = false;
  link = false;
  read(cell: Cell, value = cell.value): Run[] {
    const label = readLabel(
      value,
      cell.style,
      /^(?:swimlane|table)$/.test(kindName(cell.style)),
    );
    this.plainer ||= label.plainer;
    this.link ||= label.link || cell.link;
    return label.runs;
  }
  /** Some of them under each other. */
  list(cells: readonly Cell[]): Run[] {
    return tidyText(
      cells.flatMap((cell, i) => [...(i ? [{ text: "\n" }] : []), ...this.read(cell)]),
    );
  }
}

const made = (
  kind: "table" | "lanes" | "class" | "entity",
  { x, y }: Box,
  look: Look,
  grid: Partial<Grid> & Pick<Grid, "columns" | "rows" | "cells">,
): Gridded => {
  const usual = newShape(kind, { x, y, width: 1, height: 1 }).grid!;
  const all: Grid = {
    ...usual,
    title: 0,
    head: false,
    side: false,
    aligns: grid.columns.map(() => "left"),
    ...grid,
  };
  const box = { x, y, width: sum(all.columns), height: all.title + sum(all.rows) };
  return fittedGrid(newShape(kind, box, { ...look, grid: all }) as Gridded);
};

export function gridFor(
  cell: Cell,
  box: Box,
  look: Look,
  holds: Holds,
): FoundGrid | null {
  const { style } = cell;
  if (number(style.get("rotation")) || cell.collapsed) return null;
  const labels = new Labels();
  const found =
    kindName(style) === "table"
      ? tableFor(cell, box, look, holds, labels)
      : kindName(style) === "swimlane"
        ? (classFor(cell, box, look, holds, labels) ??
          lanesFor(cell, box, look, holds, labels))
        : writtenClass(cell, box, look, labels);
  const { plainer, link } = labels;
  return found && { turned: false, ...found, plainer, link };
}
type Found = Pick<FoundGrid, "shape" | "parts"> &
  Partial<Pick<FoundGrid, "title" | "turned">>;

/* ---------- Lanes ---------- */

const sameColor = (one: Color, other: Color) =>
  JSON.stringify(one) === JSON.stringify(other);

/** The lanes in a pool, when they fill it side by side; null when it holds something else. */
function lanesIn(inner: readonly Cell[]): { across: boolean; lanes: Cell[] } | null {
  if (!inner.length || !inner.every(isSwimlane)) return null;
  const across = isUpright(inner[0]!.style);
  if (inner.some(({ style, collapsed }) => isUpright(style) !== across || collapsed))
    return null;
  const placed = inner.map((cell) => ({ cell, box: boxIn(cell) }));
  placed.sort((a, b) => (across ? a.box.y - b.box.y : a.box.x - b.box.x));
  const fill = placed.every(({ cell, box }, i) => {
    const last = placed[i - 1]?.box;
    if (!last) return true;
    return (
      sameColor(paintFor(cell.style).color, paintFor(placed[0]!.cell.style).color) &&
      (across
        ? near(box.y, last.y + last.height) &&
          near(box.x, last.x) &&
          near(box.width, last.width)
        : near(box.x, last.x + last.width) &&
          near(box.y, last.y) &&
          near(box.height, last.height))
    );
  });
  return fill ? { across, lanes: placed.map(({ cell }) => cell) } : null;
}

/** A pool with lanes, or a box with a title along its top or its side: that is one lane. */
function lanesFor(
  cell: Cell,
  box: Box,
  look: Look,
  holds: Holds,
  labels: Labels,
): Found | null {
  const pool = lanesIn(holds(cell));
  const lanes = pool?.lanes ?? [cell];
  const across = pool ? pool.across : isUpright(cell.style);
  const start = pool ? titleOf(cell) : 0;
  const beside = pool !== null && isUpright(cell.style);
  if (beside && !across) return null;
  const names = Math.max(...lanes.map((lane) => titleOf(lane)));
  if (names <= 0) return null;
  // Ours show what is behind them.
  const filled = [cell, ...lanes].some(({ style }) =>
    readColor(style.get("swimlaneFillColor")),
  );
  if (filled) return null;

  const first = pool ? boxIn(lanes[0]!) : null;
  if (first && !near(beside ? first.x : first.y, start)) return null;
  const room = beside
    ? { ...box, x: box.x + start, width: box.width - start }
    : { ...box, y: box.y + start, height: box.height - start };
  const sizes = pool
    ? lanes.map((lane) => (across ? boxIn(lane).height : boxIn(lane).width))
    : [across ? room.height : room.width];
  if (!near(sum(sizes), across ? room.height : room.width)) return null;

  const says = lanes.map((lane) => labels.read(lane));
  const text = pool ? labels.read(cell) : [];
  // A title along the side goes above the lanes.
  const title = beside ? (text.length ? TITLE : 0) : start;
  const own = paintFor(cell.style);
  const paint = paintFor(lanes[0]!.style);
  const color = paint.color === "white" ? own.color : paint.color;
  const draw = (title: number, names: number) =>
    made(
      "lanes",
      { ...room, y: room.y - title },
      { ...look, ...own, color, text },
      {
        title,
        ...(across
          ? {
              columns: [names, Math.max(1, room.width - names)],
              rows: sizes,
              cells: says.map((name) => [name, []]),
              side: true,
            }
          : {
              columns: sizes,
              rows: [names, Math.max(1, room.height - names)],
              cells: [says, says.map(() => [])],
              head: true,
            }),
      },
    );
  // Names and a title that need more room take it from the lanes and from above them.
  const { grid } = draw(title, names);
  const shape = draw(grid.title, across ? grid.columns[0]! : grid.rows[0]!);
  const fits =
    near(shape.width, room.width) && near(shape.height, room.height + shape.grid.title);
  if (!fits) return null;
  return {
    shape,
    parts: new Map(pool ? lanes.map((lane) => [lane, null]) : []),
    turned: beside && text.length > 0,
  };
}

/* ---------- Classes ---------- */

/** A list under a name, with at most one line in it: the methods are under that. */
function classFor(
  cell: Cell,
  box: Box,
  look: Look,
  holds: Holds,
  labels: Labels,
): Found | null {
  const { style } = cell;
  const inner = holds(cell);
  if (!isStack(style) || isUpright(style) || style.get("horizontalStack") === "1")
    return null;
  if (!inner.length || !titleOf(cell)) return null;
  if (inner.every(({ style }) => kindName(style) === "partialRectangle"))
    return listFor(cell, box, look, holds, labels);
  const kinds = inner.map(({ style }) => kindName(style));
  if (!kinds.every((kind) => kind === "text" || kind === "line")) return null;
  if (inner.some((one) => holds(one).length)) return null;
  const line = kinds.indexOf("line");
  if (line !== kinds.lastIndexOf("line")) return null;
  const parts = line < 0 ? [inner, []] : [inner.slice(0, line), inner.slice(line + 1)];
  const text = labels.read(cell);
  const shape = made(
    "class",
    box,
    { ...look, ...paintFor(style), text },
    {
      title: titleOf(cell),
      columns: [box.width],
      rows: parts.map((cells, part) =>
        part && line < 0 ? 0 : Math.max(1, sum(cells.map((one) => boxIn(one).height))),
      ),
      cells: parts.map((cells) => [labels.list(cells)]),
    },
  );
  return { shape, parts: new Map(inner.map((one) => [one, null])) };
}

/** A class written as one text, with lines between its parts. */
function writtenClass(cell: Cell, box: Box, look: Look, labels: Labels): Found | null {
  const { style, value } = cell;
  if (style.get("overflow") !== "fill" || style.get("html") !== "1") return null;
  if (kindName(style) !== "" && kindName(style) !== "rect") return null;
  const [name, ...rest] = value.split(/<hr\b[^>]*>/i);
  if (!rest.length || rest.length > 2 || !name) return null;
  const text = labels.read(cell, name);
  if (!text.length) return null;
  const shape = made(
    "class",
    box,
    { ...look, ...paintFor(style), text },
    {
      title: 1,
      columns: [box.width],
      rows: [1, rest.length > 1 ? 1 : 0],
      cells: [0, 1].map((part) => [labels.read(cell, rest[part] ?? "")]),
    },
  );
  // The last part has the room that is left.
  const left = box.height - shape.height;
  if (left <= 0) return { shape, parts: new Map() };
  const { rows } = shape.grid;
  const last = rest.length - 1;
  const grid = {
    ...shape.grid,
    rows: rows.map((height, row) => (row === last ? height + left : height)),
  };
  return { shape: { ...shape, height: box.height, grid }, parts: new Map() };
}

/* ---------- Tables ---------- */

const KEY = /^\s*(?:(?:PK|FK|UK|AK|U|I)\d*[\s,]*)+$/i;
const LEAST = 24;

/** A row of a table: its cells from left to right. */
interface Row {
  cell: Cell;
  cells: Cell[];
  height: number;
}

/** A table of a database whose rows are under each other, each with its key in it. */
function listFor(
  cell: Cell,
  box: Box,
  look: Look,
  holds: Holds,
  labels: Labels,
): Found | null {
  const rows = holds(cell);
  const keys = rows.map(holds);
  if (keys.some((inner) => inner.length > 1 || inner.some((key) => holds(key).length)))
    return null;
  const wide = Math.max(LEAST, ...keys.flat().map((key) => boxIn(key).width));
  const shape = entity(cell, box, look, labels, {
    rows: rows.map((row) => Math.max(1, boxIn(row).height)),
    columns: [wide, Math.max(LEAST, box.width - wide - LEAST), LEAST],
    cells: rows.map((row, i) => [
      keys[i]![0] ? labels.read(keys[i]![0]) : [],
      labels.read(row),
      [],
    ]),
  });
  const parts = rows.flatMap((row, i) =>
    [row, ...keys[i]!].map((one): [Cell, number] => [one, i]),
  );
  return { shape, parts: new Map(parts) };
}

const entity = (
  cell: Cell,
  box: Box,
  look: Look,
  labels: Labels,
  grid: Pick<Grid, "columns" | "rows" | "cells">,
): Gridded => {
  const text = labels.read(cell);
  const { color, lineWidth } = paintFor(cell.style);
  return made(
    "entity",
    box,
    { ...look, color, lineWidth, text },
    {
      title: titleOf(cell),
      ...grid,
    },
  );
};

function tableFor(
  cell: Cell,
  box: Box,
  look: Look,
  holds: Holds,
  labels: Labels,
): Found | null {
  const { style } = cell;
  const rows = holds(cell)
    .map((row): Row => {
      const cells = holds(row).toSorted((a, b) => boxIn(a).x - boxIn(b).x);
      return { cell: row, cells, height: boxIn(row).height };
    })
    .toSorted((a, b) => boxIn(a.cell).y - boxIn(b.cell).y);
  const [first] = rows;
  if (!first?.cells.length) return null;
  const columns = first.cells.map((one) => boxIn(one).width);
  const plain = rows.every(
    ({ cell: row, cells, height }) =>
      kindName(row.style) === "tableRow" &&
      height > 0 &&
      cells.length === columns.length &&
      cells.every(
        (one, i) =>
          near(boxIn(one).width, columns[i]!) &&
          columns[i]! > 0 &&
          number(one.style.get("rowspan"), 1) === 1 &&
          number(one.style.get("colspan"), 1) === 1 &&
          !isPicture(one.style) &&
          !holds(one).length,
      ),
  );
  if (!plain) return null;

  // Ours has one color, for its headings.
  const fillOf = ({ style }: Cell) => {
    const fill = readColor(style.get("fillColor"));
    return fill === "#ffffff" ? undefined : (fill ?? undefined);
  };
  const fills = rows.map((row) =>
    row.cells.map((one) => fillOf(one) ?? fillOf(row.cell)),
  );
  const [heading] = fills[0]!;
  const head = rows.length > 1 && heading !== undefined;
  const same = fills.every((row, i) =>
    row.every((fill) => fill === (head && !i ? heading : undefined)),
  );
  if (!same) return null;

  const [sample] = rows.at(-1)!.cells;
  const text: Look = {
    font: fontOf(sample!.style),
    size: number(sample!.style.get("fontSize"), 12),
  };
  const cells = rows.map((row) => row.cells.map((one) => labels.read(one)));
  const parts = (keep: boolean) =>
    new Map(
      rows.flatMap((row, i) =>
        [row.cell, ...row.cells].map((one): [Cell, number | null] => [
          one,
          keep ? i : null,
        ]),
      ),
    );
  const sizes = rows.map(({ height }) => height);
  const start = Math.max(0, number(style.get("startSize")));

  const keys = cells.map(([key]) => textOf(key!));
  const hasKeys =
    start > 0 &&
    !head &&
    (columns.length === 2 || columns.length === 3) &&
    keys.some((key) => KEY.test(key)) &&
    keys.every((key) => !key.trim() || KEY.test(key));
  if (hasKeys) {
    const [key, name, kind] = columns as [number, number, number?];
    const shape = entity(cell, box, { ...look, ...text }, labels, {
      columns: [key, kind ? name : Math.max(LEAST, name - LEAST), kind ?? LEAST],
      rows: sizes,
      cells: cells.map((row) => [row[0]!, row[1]!, row[2] ?? []]),
    });
    return { shape, parts: parts(true) };
  }

  const { color, lineWidth } = paintFor(style);
  const line = typeof color === "string" ? "#000000" : color.line;
  const alignOf = (column: number): Align => {
    const align = rows.at(-1)!.cells[column]!.style.get("align");
    return align === "left" || align === "right" ? align : "center";
  };
  const shape = made(
    "table",
    { ...box, y: box.y + start },
    {
      ...look,
      ...text,
      lineWidth,
      color: head ? { fill: heading, line } : start ? { fill: "#ffffff", line } : color,
    },
    {
      columns,
      rows: sizes,
      cells,
      head,
      lines:
        style.get("columnLines") !== "0"
          ? "all"
          : style.get("rowLines") !== "0"
            ? "rows"
            : "head",
      aligns: columns.map((_, column) => alignOf(column)),
    },
  );
  const says = start ? labels.read(cell) : [];
  const title = says.length
    ? newShape(
        "rectangle",
        { ...box, width: shape.width, height: start },
        { ...look, color, lineWidth, text: says },
      )
    : undefined;
  return { shape, parts: parts(false), ...(title && { title }) };
}
