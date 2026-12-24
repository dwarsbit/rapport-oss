import { cropOf, onSheet } from "./crop";
import { boxAround, distance, grown, holds, middle } from "./geometry";
import type { Align, Box, LabelView, PictureShape, Point, Spot } from "./model";
import { layOut, lineHeight, sizeOf, type Line } from "./text";

/** Where the labels of a picture go. scene.ts draws them. */

/** The widest a label gets before it wraps. */
const WIDEST = 160;
/** Between the picture and the words beside it, and the least of it when someone moves them. */
const [BESIDE, LEAST_BESIDE] = [28, 8];
/** Between words above each other. */
const APART = 3;
/** Between words and their line, or their number. */
const GAP = 5;
/** The room around words on the picture. */
const ROOM = { x: 6, y: 2 };
/** Between the picture and the list below it, and between the columns and rows of that list. */
const LIST = { gap: 10, column: 20, row: 6 };

export interface PlacedLabel {
  /** Which of the picture's labels it is. */
  index: number;
  /** Counted from 1, without those that don't show. */
  number: number;
  /** The place it is about, on the sheet. */
  spot: Point;
  lines: Line[];
  /** Its words, also when there are none yet: where typing them starts. */
  words: Box;
  align: Align;
  /** Where its line starts, beside the words. */
  start: Point | null;
  /** The middle of its number in the list. */
  listed: Point | null;
}

export interface LabelLayout {
  view: LabelView;
  labels: PlacedLabel[];
  /** The widest their words get. */
  most: number;
  /** How large what is on the spot is: a dot, or a number in a circle. */
  radius: number;
  letter: { line: Line; box: Box } | null;
  /** Below everything: where a caption can start. */
  bottom: number;
}

/** Whether a place in the picture's pixels is in the part that shows. */
function shows({ picture }: PictureShape, { x, y }: Point): boolean {
  const crop = cropOf(picture);
  if (!holds(crop, { x, y })) return false;
  if (picture.mask !== "circle") return true;
  const { x: cx, y: cy } = middle(crop);
  return ((x - cx) / crop.width) ** 2 + ((y - cy) / crop.height) ** 2 <= 0.25;
}

/** Which labels show: one whose spot is cropped away is only kept. */
export const visibleLabels = (shape: PictureShape): number[] =>
  shape.picture.labels.flatMap((label, index) => (shows(shape, label) ? [index] : []));

/** Moves places on a line as little as needed to give each its length, in the same order. */
export function pushedApart(
  wanted: readonly { at: number; length: number }[],
): number[] {
  const blocks: { count: number; length: number; sum: number }[] = [];
  const topOf = ({ count, length, sum }: (typeof blocks)[number]) =>
    sum / count - length / 2;
  for (const { at, length } of wanted) {
    let block = { count: 1, length, sum: at };
    let before = blocks.at(-1);
    // Two that touch move on as one, with their middle where they both want to be.
    while (before && topOf(before) + before.length > topOf(block)) {
      blocks.pop();
      block = {
        count: before.count + block.count,
        length: before.length + block.length,
        sum: before.sum + block.sum,
      };
      before = blocks.at(-1);
    }
    blocks.push(block);
  }
  const places: number[] = [];
  for (const block of blocks) {
    let top = topOf(block);
    for (let i = 0; i < block.count; i++) {
      const { length } = wanted[places.length]!;
      places.push(top + length / 2);
      top += length;
    }
  }
  return places;
}

/** Where words go that someone moved to a side of the picture. */
function movedTo(
  shape: Box,
  { side, at, off }: NonNullable<Spot["to"]>,
  size: Size,
): Box {
  const { x, y, width, height } = shape;
  const level = side === "left" || side === "right";
  return {
    ...size,
    x: level
      ? side === "left"
        ? x - off - size.width
        : x + width + off
      : x + at * width - size.width / 2,
    y: level
      ? y + at * height - size.height / 2
      : side === "top"
        ? y - off - size.height
        : y + height + off,
  };
}
type Size = Pick<Box, "width" | "height">;

/** The side and the place that words with this middle get. They stay beside the picture. */
export function placeBeside(
  shape: Box,
  { x: cx, y: cy }: Point,
  size: Size,
): NonNullable<Spot["to"]> {
  const { x, y, width, height } = shape;
  const out = [
    ["left", x - cx, size.width],
    ["right", cx - x - width, size.width],
    ["top", y - cy, size.height],
    ["bottom", cy - y - height, size.height],
  ] as const;
  const [side, far, own] = out.reduce((a, b) =>
    b[1] - b[2] / 2 > a[1] - a[2] / 2 ? b : a,
  );
  return {
    side,
    at: side === "left" || side === "right" ? (cy - y) / height : (cx - x) / width,
    off: Math.max(LEAST_BESIDE, far - own / 2),
  };
}

export function labelsOf(shape: PictureShape): LabelLayout {
  const { picture, x, y, width, height, font, size } = shape;
  const view = picture.show;
  const most = view === "numbers" ? Math.max(WIDEST, width - 40) : WIDEST;
  const labels = picture.labels.flatMap((label, index) => {
    if (!shows(shape, label)) return [];
    const lines = label.text.length ? layOut(label.text, font, size, most) : [];
    const own = sizeOf(lines);
    const words = {
      width: Math.max(own.width, 4),
      height: Math.max(own.height, lineHeight(size)),
    };
    return [{ index, spot: onSheet(shape, label), lines, words, to: label.to }];
  });
  const letter = picture.letter
    ? layOut([{ text: picture.letter, bold: true }], font, size, Infinity)[0]
    : undefined;
  const placed = {
    lines: () => inColumns(shape, labels),
    numbers: () => inList(shape, labels),
    words: () => onSpots(shape, labels),
  }[view]();
  const bottom = y + height;
  return {
    view,
    labels: placed,
    most,
    radius:
      view === "numbers" ? numberRadius(size) : view === "lines" ? size * 0.27 : 0,
    letter: letter
      ? {
          line: letter,
          box: {
            x: x - 8 - letter.width,
            y,
            width: letter.width,
            height: letter.height,
          },
        }
      : null,
    bottom: Math.max(
      bottom,
      ...placed
        .filter(({ words, listed }) => listed || words.y >= bottom)
        .map(({ words }) => words.y + words.height),
    ),
  };
}
const numberRadius = (size: number) => size * 0.72;

interface Measured {
  index: number;
  spot: Point;
  lines: Line[];
  words: Size;
  to: Spot["to"];
}

/** Words left and right of the picture, each on the side its spot is nearest to. */
function inColumns(shape: PictureShape, labels: readonly Measured[]): PlacedLabel[] {
  const center = middle(shape).x;
  const boxes = new Map<number, { side: string; box: Box }>();
  for (const { index, words, to } of labels)
    if (to) boxes.set(index, { side: to.side, box: movedTo(shape, to, words) });
  for (const side of ["left", "right"] as const) {
    const column = labels
      .filter(({ to, spot }) => !to && (side === "left") === spot.x < center)
      .sort((a, b) => a.spot.y - b.spot.y || a.spot.x - b.spot.x);
    const places = pushedApart(
      column.map(({ spot, words }) => ({ at: spot.y, length: words.height + APART })),
    );
    column.forEach(({ index, words }, i) => {
      const at = (places[i]! - shape.y) / shape.height;
      boxes.set(index, { side, box: movedTo(shape, { side, at, off: BESIDE }, words) });
    });
  }
  return labels.map(({ index, spot, lines }, i) => {
    const { side, box } = boxes.get(index)!;
    const { x: cx, y: cy } = middle(box);
    const [right, bottom] = [box.x + box.width, box.y + box.height];
    return {
      index,
      number: i + 1,
      spot,
      lines,
      words: box,
      align: side === "left" ? "right" : side === "right" ? "left" : "center",
      start:
        side === "left"
          ? { x: right + GAP, y: cy }
          : side === "right"
            ? { x: box.x - GAP, y: cy }
            : { x: cx, y: side === "top" ? bottom : box.y },
      listed: null,
    };
  });
}

/** Numbers on the picture, and what they mean in columns below it. */
function inList(shape: PictureShape, labels: readonly Measured[]): PlacedLabel[] {
  const { x, y, width, height, size } = shape;
  const radius = numberRadius(size);
  const before = 2 * radius + GAP;
  const widest = before + Math.max(0, ...labels.map(({ words }) => words.width));
  const step = widest + LIST.column;
  const columns = Math.max(
    1,
    Math.min(labels.length, Math.floor((width + LIST.column) / step)),
  );
  const left = x + (width - (columns * step - LIST.column)) / 2;
  let top = y + height + LIST.gap;
  const placed: PlacedLabel[] = [];
  for (let first = 0; first < labels.length; first += columns) {
    const row = labels.slice(first, first + columns);
    const high = Math.max(2 * radius, ...row.map(({ words }) => words.height));
    row.forEach(({ index, spot, lines, words }, i) => {
      const from = left + i * step;
      const line = Math.max(2 * radius, lineHeight(size));
      placed.push({
        index,
        number: first + i + 1,
        spot,
        lines,
        words: { ...words, x: from + before, y: top + (line - lineHeight(size)) / 2 },
        align: "left",
        start: null,
        // Beside the first line of its words.
        listed: { x: from + radius, y: top + line / 2 },
      });
    });
    top += high + LIST.row;
  }
  return placed;
}

/** Words on their spot, kept on the picture. */
function onSpots(shape: PictureShape, labels: readonly Measured[]): PlacedLabel[] {
  const { x, y, width, height } = shape;
  const inside = (at: number, length: number, low: number, all: number, room: number) =>
    Math.max(low + room, Math.min(at - length / 2, low + all - length - room));
  return labels.map(({ index, spot, lines, words }, i) => ({
    index,
    number: i + 1,
    spot,
    lines,
    words: {
      ...words,
      x: inside(spot.x, words.width, x, width, ROOM.x + 2),
      y: inside(spot.y, words.height, y, height, ROOM.y + 2),
    },
    align: "center",
    start: null,
    listed: null,
  }));
}

/** The paper behind words on the picture. */
export const paperOf = ({ x, y, width, height }: Box): Box => ({
  x: x - ROOM.x,
  y: y - ROOM.y,
  width: width + 2 * ROOM.x,
  height: height + 2 * ROOM.y,
});

/** The boxes that labels and the letter take, for the size of a drawing. */
export const roomOfLabels = (shape: PictureShape): Box[] => {
  const { view, labels, letter, radius } = labelsOf(shape);
  return [
    ...(letter ? [letter.box] : []),
    ...labels.flatMap(({ spot, words, listed }) =>
      view === "words"
        ? [paperOf(words)]
        : [spot, ...(listed ? [listed] : [])]
            .map((at): Box => grown({ ...at, width: 0, height: 0 }, radius + 1))
            .concat(words),
    ),
  ];
};

/** The label under a point, and whether that is its words or the place they are about. */
export function labelAt(
  shape: PictureShape,
  point: Point,
  near: number,
): { index: number; part: "words" | "spot" } | null {
  const { view, labels, radius } = labelsOf(shape);
  for (const { index, spot, words, listed } of [...labels].reverse()) {
    if (view !== "words" && distance(spot, point) <= radius + near)
      return { index, part: "spot" };
    const box = listed
      ? boxAround([words, grown({ ...listed, width: 0, height: 0 }, radius)])!
      : view === "words"
        ? paperOf(words)
        : grown(words, 2);
    // On the picture, words are on their spot: they move together.
    if (holds(box, point)) return { index, part: view === "words" ? "spot" : "words" };
  }
  return null;
}
