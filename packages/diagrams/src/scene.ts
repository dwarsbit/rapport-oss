import {
  boxAround,
  distance,
  grown,
  holds,
  pathOf,
  polygon,
  type Path,
  type Piece,
} from "./geometry";
import {
  isArrow,
  isPicture,
  isShape,
  type Arrow,
  type Box,
  type Drawing,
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
  boxOfPieces,
  lengthOfAll,
  pointAt,
  routed,
  type Routed,
} from "./route";
import { CORNER, ellipsePath, outlineOfShape, roundedPath, textIn } from "./shapes";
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
    }
  | {
      is: "text";
      line: Line;
      /** Where its first letter stands. */
      at: Point;
      align: Shape["align"];
      size: number;
      ink: string;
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
): Mark[] {
  let top = box.y;
  return lines.flatMap((line): Mark[] => {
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
    return line.pieces.map((piece): Mark => {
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
  const { kind, lineWidth: width, lineStyle, size, align } = shape;
  const { fill, line, ink } = paintOf(shape.color, dark);
  const dash = dashes(lineStyle, width);
  const { edge, extra, open } = outlineOfShape(shape);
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
      // A white frame shows the sheet, so what is in it isn't hidden.
      fill: open || (kind === "frame" && shape.color === "white") ? null : fill,
      line: width ? line : null,
      width,
      dash,
    });
    if (extra && width)
      marks.push({ is: "path", path: extra, fill: null, line, width, dash });
  }
  const { lines, box } = textIn(shape);
  const color =
    kind === "text" && shape.color !== "white"
      ? line
      : // Its caption is on the sheet: the color is only for its border.
        kind === "picture"
        ? paintOf("white", dark).ink
        : ink;
  marks.push(...textMarks(lines, box, kind === "brace" ? "right" : align, size, color));
  return marks;
}

/* ---------- Arrows ---------- */

const headLength = (head: Head, width: number) =>
  head === "filled" ? 6 + width * 2.6 : head === "open" ? 5 + width * 2.4 : 0;

function headMarks(
  head: Head,
  tip: Point,
  back: Point,
  line: string,
  width: number,
): Mark[] {
  if (head === "none") return [];
  if (head === "dot") {
    const r = 2 + width * 1.2;
    const box = { x: tip.x - r, y: tip.y - r, width: 2 * r, height: 2 * r };
    return [
      {
        is: "path",
        path: ellipsePath(box),
        fill: line,
        line: null,
        width: 0,
        dash: [],
      },
    ];
  }
  const length = headLength(head, width);
  const away = distance(tip, back) || 1;
  const [ux, uy] = [(back.x - tip.x) / away, (back.y - tip.y) / away];
  const half = length * (head === "filled" ? 0.42 : 0.5);
  const at = (along: number, side: number) =>
    [tip.x + ux * along - uy * side, tip.y + uy * along + ux * side] as const;
  if (head === "filled")
    return [
      {
        is: "path",
        path: polygon([at(0, 0), at(length, half), at(length, -half)]),
        fill: line,
        line: null,
        width: 0,
        dash: [],
      },
    ];
  const [one, two] = [at(length, half), at(length, -half)];
  return [
    {
      is: "path",
      path: [
        ["M", ...one],
        ["L", tip.x, tip.y],
        ["L", ...two],
      ],
      fill: null,
      line,
      width,
      dash: [],
    },
  ];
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
  const { line, ink } = {
    line: paintOf(arrow.color, dark).line,
    ink: paintOf("white", dark).ink,
  };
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
  // The line stops inside a filled head: its own end would stick out past the tip.
  const stop = (head: Head) => (head === "filled" ? back(head) * 0.8 : 0);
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
      width,
    ),
    ...headMarks(
      arrow.endHead,
      pieces.at(-1)!.to,
      pointAt(pieces, length - back(arrow.endHead)),
      line,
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
      mark.is === "path" && mark.fill
        ? [boxOfPath(mark.path)]
        : mark.is === "path" && mark.line
          ? [grown(boxOfPath(mark.path), mark.width / 2)]
          : [],
    );
    return boxAround([line, ...heads, ...(item.text.length ? [drawn.label] : [])])!;
  }
  const { lines, box } = textIn(item);
  const wide = sizeOf(lines);
  const free = box.width - wide.width;
  const align = item.kind === "brace" ? "right" : item.align;
  const text = {
    x: box.x + (align === "left" ? 0 : align === "right" ? free : free / 2),
    y: box.y,
    ...wide,
  };
  const { x, y, width, height } = item;
  const own = { x, y, width, height };
  return boxAround([
    item.kind === "text" ? own : grown(own, item.lineWidth / 2),
    ...(lines.length ? [text] : []),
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
