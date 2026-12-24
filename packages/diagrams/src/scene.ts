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
  isShape,
  type Arrow,
  type Box,
  type Drawing,
  type Head,
  type Item,
  type Point,
  type Shape,
} from "./model";
import { paintOf } from "./paint";
import {
  between,
  boxOfPieces,
  lengthOfAll,
  pointAt,
  routed,
  type Routed,
} from "./route";
import { ellipsePath, outline, textIn } from "./shapes";
import { baseline, layOut, lineHeight, sizeOf, type Line } from "./text";

/**
 * A drawing as marks: paths and lines of text with their places. The screen, the saved picture,
 * the PNG and the PDF all draw these same marks, so they look the same.
 */
export type Mark =
  | {
      is: "path";
      path: Path;
      fill: string | null;
      line: string | null;
      width: number;
      dash: readonly number[];
    }
  | {
      is: "text";
      line: Line;
      /** Where its first letter stands. */
      at: Point;
      align: Shape["align"];
      size: number;
      ink: string;
    };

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
): Mark[] {
  const step = lineHeight(size);
  return lines.flatMap((line, i): Mark[] => {
    if (!line.pieces.length) return [];
    const free = box.width - line.width;
    const x = box.x + (align === "left" ? 0 : align === "right" ? free : free / 2);
    const y = box.y + (i + 0.5) * step + baseline(size);
    return [{ is: "text", line, at: { x, y }, align, size, ink }];
  });
}

export function shapeMarks(shape: Shape, dark = false): Mark[] {
  const { kind, lineWidth: width, lineStyle, size, align } = shape;
  const { fill, line, ink } = paintOf(shape.color, dark);
  const dash = dashes(lineStyle, width);
  const { edge, extra, open } = outline(kind, shape);
  const marks: Mark[] = [];
  if (kind !== "text") {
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
  const color = kind === "text" && shape.color !== "white" ? line : ink;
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
  const text = sizeOf(lines, size);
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
  const wide = sizeOf(lines, item.size);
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
