import {
  boxAround,
  distance,
  grown,
  holds,
  middle,
  pathOf,
  polygon,
  turned,
  turnedPath,
  type Path,
  type Piece,
} from "./geometry";
import {
  hasGrid,
  holdsItems,
  isArrow,
  isPicture,
  isShape,
  type Arrow,
  type Box,
  type Drawing,
  type Gridded,
  type Head,
  type Item,
  type Picture,
  type PictureShape,
  type Point,
  type Shape,
} from "./model";
import { wholeBox } from "./crop";
import { placedPath } from "./formula";
import { labelsOf, paperOf, roomOfLabels } from "./labels";
import { paintOf } from "./paint";
import {
  between,
  headLength,
  boxOfPieces,
  lengthOfAll,
  pointAt,
  routed,
  type Routed,
} from "./route";
import { cellsOf, isHeading, linesOf, placedCell, type Cell } from "./grid";
import {
  CORNER,
  CORNERS,
  ellipsePath,
  LIFE,
  outline,
  roundedPath,
  roundedTop,
  textIn,
  wordsBox,
} from "./shapes";
import { layOut, lineHeight, sizeOf, SMALL, type Line } from "./text";

/**
 * A drawing as marks: paths and lines of text with their places. The screen, the saved picture,
 * the PNG and the PDF all draw these same marks, so they look the same.
 */
export type Mark =
  | PictureMark
  | {
      is: "path";
      path: Path;
      fill: string | null;
      line: string | null;
      width: number;
      dash: readonly number[];
      /** It is a formula in this text. */
      written?: Part;
      /** The cell that text is in, for a shape with rows and columns. */
      cell?: Cell;
    }
  | {
      is: "text";
      line: Line;
      /** Where its first letter stands. */
      at: Point;
      align: Shape["align"];
      size: number;
      ink: string;
      /** Its line goes down or up instead of to the right: it is turned around `at`. */
      turn?: 90 | 270;
      /** The cell it is in, for a shape with rows and columns. */
      cell?: Cell;
      of: Part;
    };

/**
 * Which text of an item some words are: its own, or that of a label on its picture, by its place
 * among them. Nobody types a "sign": it is a number or a letter that we set.
 */
export type Part = "text" | "sign" | number;

/** A picture. What we write in files holds only the part that shows (pixels.ts). */
export interface PictureMark {
  is: "picture";
  id: string;
  picture: Picture;
  /** Where all of it lies, also the part that doesn't show. */
  whole: Box;
  /** What it is cut to. */
  edge: Path;
  /** How round its corners are. */
  radius: number;
}

const dashes = (style: Item["lineStyle"], width: number): readonly number[] =>
  style === "dashed"
    ? [width * 2 + 3, width + 2.5]
    : style === "dotted"
      ? // With round ends, a line of no length is a dot.
        [0, width * 2 + 1]
      : [];

/** Lines of text, their first at the top of `box`. */
function textMarks(
  lines: readonly Line[],
  box: Box,
  align: Shape["align"],
  size: number,
  ink: string,
  of: Part = "text",
): WordMark[] {
  let top = box.y;
  return lines.flatMap((line): WordMark[] => {
    const y = top + line.base;
    top += line.height;
    if (!line.pieces.length) return [];
    const free = box.width - line.width;
    const x = box.x + (align === "left" ? 0 : align === "right" ? free : free / 2);
    if (!line.pieces.some(({ small, formula }) => small || formula))
      return [{ is: "text", line, at: { x, y }, align, size, ink, of }];
    // Small letters stand at another height, and a formula is an outline: each piece gets its own
    // place.
    let from = x;
    return line.pieces.map((piece): WordMark => {
      const { small, formula, width } = piece;
      const at = { x: from, y: small ? y - SMALL[small] * size : y };
      from += width;
      if (formula)
        return {
          is: "path",
          path: placedPath(formula, size, at),
          fill: ink,
          line: null,
          width: 0,
          dash: [],
          written: of,
        };
      return {
        is: "text",
        line: { ...line, pieces: [piece], width },
        at,
        align: "left",
        size: small ? size * SMALL.size : size,
        ink,
        of,
      };
    });
  });
}

/** What text is made of: words, and the paths of formulas. */
type WordMark = Exclude<Mark, PictureMark>;

/** Marks turned around a point. */
const turnedMarks = (marks: WordMark[], around: Point, turn: 90 | 270): WordMark[] =>
  marks.map((mark) =>
    mark.is === "path"
      ? { ...mark, path: turnedPath(mark.path, around, turn) }
      : { ...mark, at: turned(mark.at, around, turn), turn },
  );

/** A shape you see the sheet through when it is white, so what is in it isn't hidden. */
export const showsSheet = ({ kind, color }: Shape): boolean =>
  holdsItems({ kind }) && color === "white";

/** Shapes with rows and columns: headings in the shape's color, the rest as white as the sheet. */
function gridMarks(shape: Gridded, dark: boolean): Mark[] {
  const { kind, x, y, width, height, grid, size, color, lineWidth } = shape;
  const { fill, line, ink } = paintOf(color, dark);
  const plain = paintOf("white", dark);
  const { across, down } = linesOf(shape);
  const [top, end] = [down[0]!, x + width];
  const dash = dashes(shape.lineStyle, lineWidth);
  const { edge } = outline(shape);
  const marks: Mark[] = [];
  const area = (path: Path, color: string | null) => {
    if (color)
      marks.push({ is: "path", path, fill: color, line: null, width: 0, dash: [] });
  };
  const rule = (from: Point, to: Point, thick = false) => {
    if (!lineWidth) return;
    marks.push({
      is: "path",
      path: [
        ["M", from.x, from.y],
        ["L", to.x, to.y],
      ],
      fill: null,
      line,
      width: thick ? lineWidth : Math.min(lineWidth, Math.max(0.75, lineWidth * 0.66)),
      dash: thick ? dash : [],
    });
  };
  const level = (at: number, thick = false) =>
    rule({ x, y: at }, { x: end, y: at }, thick);

  // Lanes are drawn in: you see the sheet through them.
  area(edge, fill && kind !== "lanes" ? plain.fill : null);
  // White on white wouldn't show what is a heading.
  const strong = color === "white" ? paintOf("gray", dark).fill : fill;
  const heading = (box: Box) => {
    const { x, y, width, height } = box;
    area(
      kind === "entity" && box.y === shape.y
        ? roundedTop(box, CORNERS)
        : polygon([
            [x, y],
            [x + width, y],
            [x + width, y + height],
            [x, y + height],
          ]),
      strong,
    );
  };
  if (grid.title) heading({ x, y, width, height: grid.title });
  if (grid.head) heading({ x, y: top, width, height: grid.rows[0]! });
  if (grid.side) {
    const from = grid.head ? down[1]! : top;
    heading({ x, y: from, width: grid.columns[0]!, height: y + height - from });
  }

  // Only the lines around the headings: the way journals set a table.
  const open = kind === "table" && grid.lines === "head";
  if (kind === "table" || kind === "lanes" || kind === "class")
    if (!open)
      grid.rows.forEach((high, row) => {
        if (row && high && !(row === 1 && grid.head)) level(down[row]!);
      });
  if (kind === "lanes" || (kind === "table" && grid.lines === "all"))
    across.slice(1, -1).forEach((at) => {
      rule({ x: at, y: top }, { x: at, y: y + height });
    });
  if (grid.title && down.at(-1)! > top) level(top, true);
  if (grid.head && grid.rows.length > 1) level(down[1]!, true);

  for (const cell of cellsOf(shape)) {
    const { lines, box, align, turn, around } = placedCell(shape, cell);
    const words = textMarks(
      lines,
      box,
      align,
      size,
      isHeading(shape, cell) ? ink : plain.ink,
    );
    marks.push(
      ...(turn ? turnedMarks(words, around, turn) : words).map((mark) => ({
        ...mark,
        cell,
      })),
    );
  }
  if (!lineWidth) return marks;
  if (open) {
    level(y, true);
    level(y + height, true);
    // The edge goes last, over the headings.
  } else
    marks.push({ is: "path", path: edge, fill: null, line, width: lineWidth, dash });
  return marks;
}

/** What is around a picture and on it: its letter, and its labels with their lines. */
function labelMarks(shape: PictureShape, dark: boolean): Mark[] {
  const { font, size } = shape;
  const { view, labels, letter, radius } = labelsOf(shape);
  const { fill, ink } = paintOf("white", dark);
  const paper = fill ?? "#ffffff";
  const thin = size / 11;
  const path = (path: Path, look: { fill?: string; line?: string; width?: number }) =>
    ({
      is: "path",
      path,
      fill: look.fill ?? null,
      line: look.line ?? null,
      width: look.width ?? 0,
      dash: [],
    }) satisfies Mark;
  const circle = ({ x, y }: Point) =>
    ellipsePath({
      x: x - radius,
      y: y - radius,
      width: 2 * radius,
      height: 2 * radius,
    });
  const marks: Mark[] = [];
  if (letter)
    marks.push(...textMarks([letter.line], letter.box, "left", size, ink, "sign"));
  if (view === "lines") {
    const lines = labels.flatMap(({ start, spot }): Path[] =>
      start
        ? [
            [
              ["M", start.x, start.y],
              ["L", spot.x, spot.y],
            ],
          ]
        : [],
    );
    // Light around dark, or the other way round: it shows on any photo.
    marks.push(
      ...lines.map((line) => path(line, { line: paper, width: 3 * thin })),
      ...lines.map((line) => path(line, { line: ink, width: thin })),
      ...labels.map(({ spot }) =>
        path(circle(spot), { fill: ink, line: paper, width: 1.4 * thin }),
      ),
    );
  }
  for (const { index, number, spot, words, lines, align, listed } of labels) {
    if (view === "words")
      marks.push(path(roundedPath(paperOf(words), 4), { fill: paper }));
    if (listed)
      for (const at of [spot, listed]) {
        marks.push(path(circle(at), { fill: paper, line: ink, width: thin }));
        const digits = layOut([{ text: String(number) }], font, size * 0.82, Infinity);
        const { height } = sizeOf(digits);
        const box = { x: at.x, y: at.y - height / 2, width: 0, height };
        marks.push(...textMarks(digits, box, "center", size * 0.82, ink, "sign"));
      }
    marks.push(...textMarks(lines, words, align, size, ink, index));
  }
  return marks;
}

export function shapeMarks(shape: Shape, dark = false): Mark[] {
  if (hasGrid(shape)) return gridMarks(shape, dark);
  const { kind, lineWidth: width, lineStyle, size } = shape;
  const { fill, line, ink } = paintOf(shape.color, dark);
  const dash = dashes(lineStyle, width);
  const { edge, extra, open } = outline(shape);
  const plain = { is: "path", fill: null, line: null, width: 0, dash: [] } as const;
  const marks: Mark[] = [];
  if (isPicture(shape)) {
    marks.push({
      is: "picture",
      id: shape.id,
      picture: shape.picture,
      whole: wholeBox(shape),
      edge,
      radius: CORNER,
    });
    if (width) marks.push({ is: "path", path: edge, fill: null, line, width, dash });
    marks.push(...labelMarks(shape, dark));
  } else if (kind !== "text") {
    marks.push({
      is: "path",
      path: edge,
      fill:
        kind === "start" || kind === "bar"
          ? line
          : kind === "end"
            ? paintOf("white", dark).fill
            : open || showsSheet(shape)
              ? null
              : fill,
      line: width ? line : null,
      width,
      dash,
    });
    if (extra && width)
      marks.push({ is: "path", path: extra, fill: null, line, width, dash });
  }
  if (kind === "end") {
    const inner = grown(shape, -Math.min(shape.width, shape.height) * 0.22);
    marks.push({ ...plain, path: ellipsePath(inner), fill: line });
  }
  if (kind === "lifeline" && width) {
    const x = shape.x + shape.width / 2;
    const thin = Math.min(width, 1.25);
    marks.push({
      is: "path",
      path: [
        ["M", x, shape.y + LIFE],
        ["L", x, shape.y + shape.height],
      ],
      fill: null,
      line,
      width: thin,
      dash: dashes("dashed", thin),
    });
  }
  const { lines, box, align, turn } = textIn(shape);
  const color =
    kind === "text" && shape.color !== "white"
      ? line
      : // Its caption is on the sheet: the color is only for its border.
        kind === "picture"
        ? paintOf("white", dark).ink
        : ink;
  const words = textMarks(lines, box, align, size, color);
  marks.push(...(turn ? turnedMarks(words, middle(shape), turn) : words));
  return marks;
}

/* ---------- Arrows ---------- */

/** How many of a thing there are: a line for one, a ring for none, a foot for many. */
const COUNTS: Partial<Record<Head, { many: boolean; none: boolean }>> = {
  one: { many: false, none: false },
  zeroOne: { many: false, none: true },
  oneMany: { many: true, none: false },
  zeroMany: { many: true, none: true },
};

/** Heads with an inside: the line stops in them, else its own end would stick out past the tip. */
const isSolid = (head: Head) =>
  head === "filled" ||
  head === "triangle" ||
  head === "diamond" ||
  head === "diamondOpen";

function headMarks(
  head: Head,
  tip: Point,
  back: Point,
  line: string,
  /** The color of the sheet, for a head that is hollow. */
  paper: string | null,
  width: number,
): Mark[] {
  if (head === "none") return [];
  const filled = { is: "path", fill: line, line: null, width: 0, dash: [] } as const;
  const lined = { is: "path", fill: null, line, width, dash: [] } as const;
  const ring = ({ x, y }: Point, r: number) =>
    ellipsePath({ x: x - r, y: y - r, width: 2 * r, height: 2 * r });
  if (head === "dot") return [{ ...filled, path: ring(tip, 2 + width * 1.2) }];

  const length = headLength(head, width);
  const away = distance(tip, back) || 1;
  const [ux, uy] = [(back.x - tip.x) / away, (back.y - tip.y) / away];
  const at = (along: number, side: number) =>
    [tip.x + ux * along - uy * side, tip.y + uy * along + ux * side] as const;
  const wedge = (half: number) =>
    polygon([at(0, 0), at(length, half), at(length, -half)]);
  const count = COUNTS[head];
  if (count) {
    const by = length / 21.5;
    const across = (along: number): Path => [
      ["M", ...at(along * by, 6.5 * by)],
      ["L", ...at(along * by, -6.5 * by)],
    ];
    const { many, none } = count;
    const near: Path = many
      ? [
          ["M", ...at(0, 7 * by)],
          ["L", ...at(12 * by, 0)],
          ["L", ...at(0, -7 * by)],
        ]
      : across(8);
    const [x, y] = at((many ? 16.5 : 14) * by, 0);
    return [
      { ...lined, path: none ? near : [...near, ...across(many ? 16 : 13)] },
      ...(none ? [{ ...lined, path: ring({ x, y }, 4.5 * by), fill: paper }] : []),
    ];
  }
  switch (head) {
    case "filled":
      return [{ ...filled, path: wedge(length * 0.42) }];
    case "triangle":
      return [{ ...lined, path: wedge(length * 0.5), fill: paper }];
    case "diamond":
    case "diamondOpen": {
      const half = [length / 2, length * 0.3] as const;
      return [
        {
          ...lined,
          path: polygon([at(0, 0), at(...half), at(length, 0), at(half[0], -half[1])]),
          fill: head === "diamond" ? line : paper,
        },
      ];
    }
    default:
      return [
        {
          ...lined,
          path: [
            ["M", ...at(length, length * 0.5)],
            ["L", tip.x, tip.y],
            ["L", ...at(length, -length * 0.5)],
          ],
        },
      ];
  }
}

export interface DrawnArrow extends Routed {
  marks: Mark[];
  /** The label's box, also when it is empty: where typing one starts. */
  label: Box;
  length: number;
}

/** How far outside an edge an arrow stops, so its tip isn't on the line. */
const gapAt = (id: string | null, shapes: ReadonlyMap<string, Shape>) => {
  const shape = id === null ? null : shapes.get(id);
  return shape && shape.kind !== "text" ? shape.lineWidth / 2 : shape ? 2 : 0;
};

export function drawnArrow(
  arrow: Arrow,
  shapes: ReadonlyMap<string, Shape>,
  dark = false,
): DrawnArrow {
  const route = routed(arrow, shapes);
  const { line } = paintOf(arrow.color, dark);
  const { ink, fill: paper } = paintOf("white", dark);
  const { lineWidth: width, size } = arrow;
  const whole = lengthOfAll(route.pieces);
  const idOf = (end: Arrow["from"]) => ("shape" in end ? end.shape : null);
  // On a very short arrow, the gaps would turn it around.
  const gaps =
    whole > 12
      ? [gapAt(idOf(arrow.from), shapes), gapAt(idOf(arrow.to), shapes)]
      : [0, 0];
  const pieces = between(route.pieces, gaps[0]!, whole - gaps[1]!);
  const length = lengthOfAll(pieces);
  if (!pieces.length || !width)
    return {
      ...route,
      marks: [],
      label: labelBox([], size, route.pieces[0]!.from),
      length,
    };

  const room = length / 2;
  const back = (head: Head) => Math.min(room, headLength(head, width) || 4);
  const stop = (head: Head) => (isSolid(head) ? back(head) * 0.8 : 0);
  const [first, last] = [stop(arrow.startHead), length - stop(arrow.endHead)];

  const lines = arrow.text.length
    ? layOut(arrow.text, arrow.font, size, LABEL_WIDTH)
    : [];
  const spotAt = arrow.labelAt * length;
  const label = labelBox(lines, size, pointAt(pieces, spotAt));
  const parts: Piece[][] = [];
  if (lines.length) {
    const hidden = grown(label, 2);
    const inside = (at: number) => holds(hidden, pointAt(pieces, at));
    let [start, end] = [spotAt, spotAt];
    while (start > first && inside(start)) start -= 1;
    while (end < last && inside(end)) end += 1;
    parts.push(between(pieces, first, start), between(pieces, end, last));
  } else parts.push(between(pieces, first, last));

  const marks: Mark[] = parts
    .filter((some) => some.length)
    .map((some) => ({
      is: "path",
      path: pathOf(some),
      fill: null,
      line,
      width,
      dash: dashes(arrow.lineStyle, width),
    }));
  marks.push(
    ...headMarks(
      arrow.startHead,
      pieces[0]!.from,
      pointAt(pieces, back(arrow.startHead)),
      line,
      paper,
      width,
    ),
    ...headMarks(
      arrow.endHead,
      pieces.at(-1)!.to,
      pointAt(pieces, length - back(arrow.endHead)),
      line,
      paper,
      width,
    ),
    ...textMarks(lines, grown(label, -LABEL_ROOM), "center", size, ink),
  );
  return { ...route, marks, label, length };
}

const LABEL_WIDTH = 200;
/** Around a label, where its line isn't drawn. */
const LABEL_ROOM = 4;

function labelBox(lines: readonly Line[], size: number, at: Point): Box {
  const text = sizeOf(lines);
  const width = Math.max(text.width, 4) + 2 * LABEL_ROOM;
  const height = Math.max(text.height, lineHeight(size)) + 2 * LABEL_ROOM;
  return { x: at.x - width / 2, y: at.y - height / 2, width, height };
}

/* ---------- The whole drawing ---------- */

export const shapesOf = ({ items }: Drawing): ReadonlyMap<string, Shape> =>
  new Map(items.filter(isShape).map((shape) => [shape.id, shape]));

export const marksOf = (
  item: Item,
  shapes: ReadonlyMap<string, Shape>,
  dark = false,
): Mark[] =>
  isArrow(item) ? drawnArrow(item, shapes, dark).marks : shapeMarks(item, dark);

/** All the room an item takes, with the width of its lines. */
export function boundsOf(item: Item, shapes: ReadonlyMap<string, Shape>): Box {
  if (isArrow(item)) {
    const drawn = drawnArrow(item, shapes);
    const line = grown(boxOfPieces(drawn.pieces), item.lineWidth / 2);
    const heads = drawn.marks.flatMap((mark) =>
      mark.is === "path" && (mark.fill || mark.line)
        ? [grown(boxOfPath(mark.path), mark.line ? mark.width / 2 : 0)]
        : [],
    );
    return boxAround([line, ...heads, ...(item.text.length ? [drawn.label] : [])])!;
  }
  const words = wordsBox(item);
  const { x, y, width, height } = item;
  const own = { x, y, width, height };
  return boxAround([
    item.kind === "text" ? own : grown(own, item.lineWidth / 2),
    ...(words ? [words] : []),
    ...(isPicture(item) ? roomOfLabels(item) : []),
  ])!;
}

const boxOfPath = (path: Path): Box => {
  const points = path.flatMap((step) => {
    const numbers = step.slice(1) as number[];
    return Array.from({ length: numbers.length / 2 }, (_, i) => ({
      x: numbers[i * 2]!,
      y: numbers[i * 2 + 1]!,
      width: 0,
      height: 0,
    }));
  });
  return boxAround(points) ?? { x: 0, y: 0, width: 0, height: 0 };
};

export interface Scene {
  box: Box;
  marks: Mark[];
}

/** White around a drawing, so lines at its edge aren't cut. */
const MARGIN = 4;

/** Everything that is drawn, and the box it fits in. */
export function sceneOf(drawing: Drawing, dark = false): Scene {
  const shapes = shapesOf(drawing);
  const box = boxAround(drawing.items.map((item) => boundsOf(item, shapes)));
  const { x, y, width, height } = grown(
    box ?? { x: 0, y: 0, width: 40, height: 40 },
    MARGIN,
  );
  const [left, top] = [Math.floor(x), Math.floor(y)];
  return {
    box: {
      x: left,
      y: top,
      width: Math.ceil(x + width) - left,
      height: Math.ceil(y + height) - top,
    },
    marks: drawing.items.flatMap((item) => marksOf(item, shapes, dark)),
  };
}
