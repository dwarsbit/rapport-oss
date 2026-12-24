import {
  crossing,
  isLevel,
  middle,
  outlineOf,
  polygon,
  turned,
  turnedBox,
  turnedPath,
  type Path,
} from "./geometry";
import { boxOfCell, fittedGrid } from "./grid";
import { labelsOf } from "./labels";
import {
  hasGrid,
  isPicture,
  type Align,
  type Box,
  type Point,
  type Shape,
  type ShapeKind,
  type Side,
  type Turn,
} from "./model";
import { layOut, lineHeight, sizeOf, type Line } from "./text";

/** What a curve needs to look like a quarter of a circle. */
const ROUND = 0.5523;

/** How round the corners of a rounded shape are. */
export const CORNER = 8;

export function roundedPath({ x, y, width, height }: Box, radius: number): Path {
  const r = Math.min(radius, width / 2, height / 2);
  const c = r * (1 - ROUND);
  const [right, bottom] = [x + width, y + height];
  return [
    ["M", x + r, y],
    ["L", right - r, y],
    ["C", right - c, y, right, y + c, right, y + r],
    ["L", right, bottom - r],
    ["C", right, bottom - c, right - c, bottom, right - r, bottom],
    ["L", x + r, bottom],
    ["C", x + c, bottom, x, bottom - c, x, bottom - r],
    ["L", x, y + r],
    ["C", x, y + c, x + c, y, x + r, y],
    ["Z"],
  ];
}

/** The corners of a database's table, and its title with only the upper two. */
export const CORNERS = 5;
export function roundedTop({ x, y, width, height }: Box, radius: number): Path {
  const r = Math.min(radius, width / 2, height);
  const c = r * (1 - ROUND);
  const [right, bottom] = [x + width, y + height];
  return [
    ["M", x, bottom],
    ["L", x, y + r],
    ["C", x, y + c, x + c, y, x + r, y],
    ["L", right - r, y],
    ["C", right - c, y, right, y + c, right, y + r],
    ["L", right, bottom],
    ["Z"],
  ];
}

export function ellipsePath({ x, y, width, height }: Box): Path {
  const [rx, ry] = [width / 2, height / 2];
  const [cx, cy] = [x + rx, y + ry];
  const [kx, ky] = [rx * ROUND, ry * ROUND];
  return [
    ["M", cx + rx, cy],
    ["C", cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry],
    ["C", cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy],
    ["C", cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry],
    ["C", cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy],
    ["Z"],
  ];
}

/** How far a parallelogram and a hexagon lean in. */
const slant = ({ width, height }: Box) => Math.min(width / 4, height / 2.5);
/** How high the round top of a cylinder is, and the wave under a document. */
const lid = ({ width, height }: Box) => Math.min(height / 3, width / 5);
const wave = ({ height }: Box) => Math.min(height / 4, 14);
/** How far the sides of a subprocess are from its edge, and a manual input slopes. */
const strip = ({ width }: Box) => Math.min(10, width / 8);
const slope = ({ height }: Box) => Math.min(height / 3, 18);
/** How deep a cube is. */
const depth = ({ width, height }: Box) => Math.min(width, height) * 0.2;
/** The part of a speech balloon under it, for its tail. */
const tail = ({ height }: Box) => height * 0.22;
/** The part above and below the shaft of a block arrow, and how long its head is. */
const shoulder = ({ height }: Box) => height * 0.22;
const headOf = ({ width, height }: Box) => Math.min(width / 2.5, height * 0.6);
/** The folded corner of a note, the sign of a component, and the tab of a package. */
const fold = ({ width, height }: Box) => Math.min(14, width / 3, height / 3);
const sign = ({ height }: Box) => Math.min(14, height / 4);
const tab = ({ width, height }: Box) => ({
  width: width * 0.45,
  height: Math.min(18, height / 4),
});
/** How high the box at the top of a lifeline is. */
export const LIFE = 40;
/** The room under the figure of an actor, for its name. */
const nameUnder = ({ height }: Box) => Math.min(24, height / 3);
/** The box of an actor with its figure in a box, and the room for its name under that. */
export const figureOver = (box: Box): Box => ({
  ...box,
  height: box.height + Math.min(24, box.height / 2),
});

export interface Outline {
  /** The edge: filled, and where arrows end. */
  edge: Path;
  /** Lines on it that aren't filled, such as the lid of a cylinder. */
  extra?: Path;
  /** The edge is a line, with nothing inside. */
  open?: boolean;
  /** Where arrows end, when that isn't the edge. */
  hull?: Path;
}

type Placed = Pick<Shape, "kind" | "turn" | "picture"> & Box;

/** The box a turned shape has when it stands level, around the same middle. */
const levelBox = (shape: Placed): Box =>
  shape.turn ? turnedBox(shape, middle(shape), shape.turn) : shape;

const MASK_KIND = {
  rectangle: "rectangle",
  rounded: "rounded",
  circle: "ellipse",
} as const;

/** The shape's own lines: a picture has those of what it is cut to. */
export function outline(shape: Placed): Outline {
  const { picture, turn } = shape;
  const kind = picture ? MASK_KIND[picture.mask] : shape.kind;
  const level = levelOutline(kind, levelBox(shape));
  if (!turn) return level;
  const [around, { edge, extra }] = [middle(shape), level];
  return {
    ...level,
    edge: turnedPath(edge, around, turn),
    ...(extra ? { extra: turnedPath(extra, around, turn) } : {}),
  };
}

const square = ({ x, y, width, height }: Box): Path =>
  polygon([
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ]);

function levelOutline(kind: ShapeKind, box: Box): Outline {
  const { x, y, width, height } = box;
  const [right, bottom] = [x + width, y + height];
  const { x: cx, y: cy } = middle(box);
  switch (kind) {
    case "rounded":
      return { edge: roundedPath(box, CORNER) };
    case "pill":
      return { edge: roundedPath(box, height / 2) };
    case "ellipse":
      return { edge: ellipsePath(box) };
    case "diamond":
      return {
        edge: polygon([
          [cx, y],
          [right, cy],
          [cx, bottom],
          [x, cy],
        ]),
      };
    case "triangle":
      return {
        edge: polygon([
          [cx, y],
          [right, bottom],
          [x, bottom],
        ]),
      };
    case "parallelogram": {
      const lean = slant(box);
      return {
        edge: polygon([
          [x + lean, y],
          [right, y],
          [right - lean, bottom],
          [x, bottom],
        ]),
      };
    }
    case "hexagon": {
      const lean = slant(box);
      return {
        edge: polygon([
          [x + lean, y],
          [right - lean, y],
          [right, cy],
          [right - lean, bottom],
          [x + lean, bottom],
          [x, cy],
        ]),
      };
    }
    case "cylinder": {
      const h = lid(box) / 2;
      const [kx, ky] = [(width / 2) * ROUND, h * ROUND];
      return {
        edge: [
          ["M", x, y + h],
          ["C", x, y + h - ky, cx - kx, y, cx, y],
          ["C", cx + kx, y, right, y + h - ky, right, y + h],
          ["L", right, bottom - h],
          ["C", right, bottom - h + ky, cx + kx, bottom, cx, bottom],
          ["C", cx - kx, bottom, x, bottom - h + ky, x, bottom - h],
          ["Z"],
        ],
        extra: [
          ["M", x, y + h],
          ["C", x, y + h + ky, cx - kx, y + 2 * h, cx, y + 2 * h],
          ["C", cx + kx, y + 2 * h, right, y + h + ky, right, y + h],
        ],
      };
    }
    case "document": {
      const h = wave(box);
      const low = bottom - h / 2;
      return {
        edge: [
          ["M", x, y],
          ["L", right, y],
          ["L", right, low],
          ["C", right - width / 3, low - h * 1.7, x + width / 3, low + h * 1.7, x, low],
          ["Z"],
        ],
      };
    }
    case "brace": {
      const w = width / 2;
      const r = Math.min(w, height / 4);
      return {
        open: true,
        edge: [
          ["M", right, y],
          ["C", cx + w * 0.3, y, cx, y + r * 0.4, cx, y + r],
          ["L", cx, cy - r],
          ["C", cx, cy - r * 0.4, cx - w * 0.3, cy, x, cy],
          ["C", cx - w * 0.3, cy, cx, cy + r * 0.4, cx, cy + r],
          ["L", cx, bottom - r],
          ["C", cx, bottom - r * 0.4, cx + w * 0.3, bottom, right, bottom],
        ],
      };
    }
    case "trapezoid": {
      const lean = slant(box);
      return {
        edge: polygon([
          [x + lean, y],
          [right - lean, y],
          [right, bottom],
          [x, bottom],
        ]),
      };
    }
    case "chevron": {
      const lean = slant(box);
      return {
        edge: polygon([
          [x, y],
          [right - lean, y],
          [right, cy],
          [right - lean, bottom],
          [x, bottom],
          [x + lean, cy],
        ]),
      };
    }
    case "blockArrow": {
      const [head, by] = [headOf(box), shoulder(box)];
      return {
        edge: polygon([
          [x, y + by],
          [right - head, y + by],
          [right - head, y],
          [right, cy],
          [right - head, bottom],
          [right - head, bottom - by],
          [x, bottom - by],
        ]),
      };
    }
    case "cube": {
      const by = depth(box);
      return {
        edge: polygon([
          [x + by, y],
          [right, y],
          [right, bottom - by],
          [right - by, bottom],
          [x, bottom],
          [x, y + by],
        ]),
        extra: [
          ["M", x, y + by],
          ["L", right - by, y + by],
          ["L", right - by, bottom],
          ["M", right - by, y + by],
          ["L", right, y],
        ],
      };
    }
    case "cloud": {
      const at = (across: number, down: number) =>
        [x + width * across, y + height * down] as const;
      const bulge = (...[a, b, c, d, e, f]: readonly number[]) =>
        ["C", ...at(a!, b!), ...at(c!, d!), ...at(e!, f!)] as const;
      return {
        edge: [
          ["M", ...at(0.2, 0.88)],
          bulge(0.05, 0.9, -0.05, 0.66, 0.08, 0.52),
          bulge(-0.03, 0.32, 0.12, 0.14, 0.27, 0.22),
          bulge(0.34, -0.06, 0.59, -0.06, 0.65, 0.13),
          bulge(0.8, 0.02, 0.97, 0.17, 0.91, 0.38),
          bulge(1.04, 0.5, 1.02, 0.82, 0.82, 0.84),
          bulge(0.77, 1.04, 0.55, 1.05, 0.48, 0.92),
          bulge(0.4, 1.04, 0.25, 1.02, 0.2, 0.88),
          ["Z"],
        ],
      };
    }
    case "callout": {
      const r = Math.min(8, width / 4, height / 4);
      const c = r * (1 - ROUND);
      const low = bottom - tail(box);
      return {
        edge: [
          ["M", x + r, y],
          ["L", right - r, y],
          ["C", right - c, y, right, y + c, right, y + r],
          ["L", right, low - r],
          ["C", right, low - c, right - c, low, right - r, low],
          ["L", x + width * 0.36, low],
          ["L", x + width * 0.2, bottom],
          ["L", x + width * 0.22, low],
          ["L", x + r, low],
          ["C", x + c, low, x, low - c, x, low - r],
          ["L", x, y + r],
          ["C", x, y + c, x + c, y, x + r, y],
          ["Z"],
        ],
      };
    }
    case "subprocess": {
      const by = strip(box);
      return {
        edge: square(box),
        extra: [
          ["M", x + by, y],
          ["L", x + by, bottom],
          ["M", right - by, y],
          ["L", right - by, bottom],
        ],
      };
    }
    case "manualInput":
      return {
        edge: polygon([
          [x, y + slope(box)],
          [right, y],
          [right, bottom],
          [x, bottom],
        ]),
      };
    case "note": {
      const by = fold(box);
      return {
        edge: polygon([
          [x, y],
          [right - by, y],
          [right, y + by],
          [right, bottom],
          [x, bottom],
        ]),
        extra: [
          ["M", right - by, y],
          ["L", right - by, y + by],
          ["L", right, y + by],
        ],
      };
    }
    case "package": {
      const { width: wide, height: high } = tab(box);
      return {
        edge: polygon([
          [x, y],
          [x + wide, y],
          [x + wide, y + high],
          [right, y + high],
          [right, bottom],
          [x, bottom],
        ]),
        extra: [
          ["M", x, y + high],
          ["L", x + wide, y + high],
        ],
      };
    }
    case "component": {
      const by = sign(box);
      const [left, top] = [right - by - 9, y + 8];
      const pin = (at: number) =>
        [
          ["M", left - 3, at],
          ["L", left + 3, at],
        ] as const;
      return {
        edge: square(box),
        extra: [
          ...square({ x: left, y: top, width: by, height: by }),
          ...pin(top + by * 0.3),
          ...pin(top + by * 0.7),
        ],
      };
    }
    case "actor": {
      const high = height - nameUnder(box);
      const r = Math.min(high * 0.16, width * 0.2);
      const [hips, arms] = [y + high * 0.66, y + high * 0.46];
      const feet = y + high - 2;
      return {
        open: true,
        hull: square(box),
        edge: [
          ...ellipsePath({ x: cx - r, y: y + 1, width: 2 * r, height: 2 * r }),
          ["M", cx, y + 1 + 2 * r],
          ["L", cx, hips],
          ["M", cx - 2 * r, arms],
          ["L", cx + 2 * r, arms],
          ["M", cx - 1.7 * r, feet],
          ["L", cx, hips],
          ["L", cx + 1.7 * r, feet],
        ],
      };
    }
    case "lifeline":
      return { edge: square({ x, y, width, height: Math.min(LIFE, height) }) };
    case "start":
    case "end":
      return { edge: ellipsePath(box) };
    case "rectangle":
    case "frame":
    case "text":
    case "picture":
    case "bar":
    case "table":
    case "lanes":
    case "class":
      return { edge: square(box) };
    case "entity":
      return { edge: roundedPath(box, CORNERS) };
  }
}

/** What an arrow to a shape ends on. */
const hullOf = (shape: Placed): Point[] => {
  const { edge, hull } = outline(shape);
  return outlineOf(hull ?? edge);
};

/** The room between a shape's edge and its text. */
export const PADDING = 10;

/** Where a shape's text goes. */
interface Room {
  box: Box;
  /** Which part of the box the text is in when it doesn't fill it. */
  from: "top" | "middle" | "bottom";
  align: Align;
  /** The box is for a shape on its side: it still has to turn around the shape's middle. */
  turn?: 90 | 270;
}

/** The largest box that fits inside a shape's edge, more or less. */
function roomIn(kind: ShapeKind, box: Box): Box {
  const { x, y, width, height } = box;
  const inset = (left: number, top: number, right = left, bottom = top): Box => ({
    x: x + Math.min(left, width / 2 - 1),
    y: y + top,
    width: Math.max(2, width - left - right),
    height: Math.max(0, height - top - bottom),
  });
  switch (kind) {
    case "text":
      return { x, y, width, height };
    case "ellipse":
      return inset(width * 0.13 + 2, height * 0.13);
    case "diamond":
      return inset(width * 0.22, height * 0.22);
    case "triangle":
      return inset(width * 0.25, height * 0.42, width * 0.25, 4);
    case "parallelogram":
    case "hexagon":
    case "trapezoid":
      return inset(slant(box) * 0.75 + 4, 6);
    case "chevron":
      return inset(slant(box) + 4, 6);
    case "blockArrow":
      return inset(PADDING, shoulder(box) + 2, headOf(box) / 2);
    case "pill":
      return inset(Math.min(height / 2, width / 4), 4);
    case "cylinder":
      return inset(PADDING, lid(box) + 2, PADDING, lid(box) / 2);
    case "cube":
      return inset(PADDING, depth(box) + 6, PADDING + depth(box), 6);
    case "cloud":
      return inset(width * 0.13, height * 0.2);
    case "callout":
      return inset(PADDING, 6, PADDING, tail(box) + 6);
    case "document":
      return inset(PADDING, 6, PADDING, wave(box) + 2);
    case "subprocess":
      return inset(strip(box) + 7, 6);
    case "manualInput":
      return inset(PADDING, slope(box) * 0.7 + 4, PADDING, 6);
    case "note":
      return inset(PADDING, 8, PADDING + 6);
    case "component":
      return inset(sign(box) + 14, 6);
    case "package":
      return inset(PADDING, tab(box).height + 8, PADDING, 8);
    case "actor": {
      // A name may be wider than the figure.
      const by = nameUnder(box);
      return { x: x - 40, y: y + height - by, width: width + 80, height: by };
    }
    case "lifeline":
      return { x: x + 6, y, width: Math.max(2, width - 12), height: LIFE };
    case "frame":
      return inset(PADDING, 8);
    default:
      return inset(PADDING, 6);
  }
}
/** Between a picture, or the list of its labels, and the caption below it. */
const CAPTION_GAP = 8;
/** The most room the text beside a brace gets before it wraps. */
const BRACE_TEXT = 160;
const BESIDE = 8;

/** The room beside the point of a brace. Its text stays level, however the brace is turned. */
function roomBeside({ x, y, width, height, turn }: Placed): Room {
  if (turn === 90 || turn === 270) {
    const left = x + (width - BRACE_TEXT) / 2;
    const above = turn === 90;
    return {
      box: {
        x: left,
        y: above ? y - BESIDE : y + height + BESIDE,
        width: BRACE_TEXT,
        height: 0,
      },
      from: above ? "bottom" : "top",
      align: "center",
    };
  }
  return {
    box: {
      x: turn ? x + width + BESIDE : x - BESIDE - BRACE_TEXT,
      y,
      width: BRACE_TEXT,
      height,
    },
    from: "middle",
    align: turn ? "left" : "right",
  };
}

function roomOf(shape: Shape): Room {
  const { kind, x, width, turn, align } = shape;
  if (kind === "brace") return roomBeside(shape);
  if (isPicture(shape)) {
    const y = labelsOf(shape).bottom + CAPTION_GAP;
    return { box: { x, y, width, height: 0 }, from: "top", align };
  }
  const box = roomIn(kind, levelBox(shape));
  const from =
    kind === "frame" || kind === "package" || kind === "actor" ? "top" : "middle";
  // Upside down, text would be hard to read: it stays as it was.
  if (turn === 180) return { box: turnedBox(box, middle(shape), turn), from, align };
  return { box, from, align, ...(turn ? { turn } : {}) };
}

export interface PlacedText {
  lines: Line[];
  /** The room of its lines: as wide as they may be, and as high as they are. */
  box: Box;
  align: Align;
  /** On its side: the box still has to turn around the shape's middle. */
  turn?: 90 | 270;
}

/** A shape's text in lines, and where its block is. An empty text has the room of one line. */
export function textIn(shape: Shape): PlacedText {
  const { kind, text, font, size } = shape;
  const { box, from, align, turn } = roomOf(shape);
  const most = kind === "text" && !shape.wraps ? Infinity : box.width;
  const lines = text.length ? layOut(text, font, size, most) : [];
  const height = lines.length ? sizeOf(lines).height : lineHeight(size);
  const free = box.height - height;
  const y = box.y + (from === "top" ? 0 : from === "bottom" ? free : free / 2);
  return { lines, box: { ...box, y, height }, align, ...(turn ? { turn } : {}) };
}

/**
 * The box of the words themselves, as they are on the sheet; null without any. Words in cells never
 * stick out of their shape.
 */
export function wordsBox(shape: Shape): Box | null {
  if (hasGrid(shape)) return null;
  const { lines, box, align, turn } = textIn(shape);
  if (!lines.length) return null;
  const { width } = sizeOf(lines);
  const free = box.width - width;
  const x = box.x + (align === "left" ? 0 : align === "right" ? free : free / 2);
  const words = { ...box, x, width };
  return turn ? turnedBox(words, middle(shape), turn) : words;
}

/** Shapes whose size doesn't follow from their text. */
const KEEPS_SIZE: ReadonlySet<ShapeKind> = new Set([
  "brace",
  "actor",
  "lifeline",
  "picture",
]);

/** The shape, made high enough for its text. A text on its own gets its text's size. */
export function fitted(shape: Shape): Shape {
  const { kind, text, font, size, turn } = shape;
  if (hasGrid(shape)) return fittedGrid(shape);
  if (kind === "text") {
    const level = levelBox(shape);
    const lines = layOut(text, font, size, shape.wraps ? level.width : Infinity);
    const { width, height } = sizeOf(lines);
    const wide = shape.wraps ? level.width : Math.max(4, Math.ceil(width));
    if (wide === level.width && height === level.height) return shape;
    // It grows to the side it isn't aligned to.
    const by = wide - level.width;
    const x = shape.align === "left" ? 0 : shape.align === "right" ? by : by / 2;
    const next = { ...level, x: level.x - x, width: wide, height };
    const {
      x: left,
      y: top,
      ...large
    } = turn ? turnedBox(next, middle(shape), turn) : next;
    return { ...shape, x: left, y: top, width: large.width, height: large.height };
  }
  if (KEEPS_SIZE.has(kind) || !text.length) return shape;
  const level = levelBox(shape);
  const room = roomIn(kind, level);
  const { height } = sizeOf(layOut(text, font, size, room.width));
  if (height <= room.height + 0.5) return shape;
  // In a diamond or an ellipse only part of the extra height is room for text.
  let low = level.height;
  let high = level.height + (height - room.height) * 4 + 40;
  for (let i = 0; i < 12; i++) {
    const middle = (low + high) / 2;
    const tried = roomIn(kind, { ...level, height: middle });
    const needs = sizeOf(layOut(text, font, size, tried.width)).height;
    if (tried.height >= needs) high = middle;
    else low = middle;
  }
  const most = Math.ceil(high);
  return turn === 90 || turn === 270
    ? { ...shape, width: most }
    : { ...shape, height: most };
}

/** The least size a shape can get by dragging. */
export function leastSize({ kind, size, turn }: Shape): {
  width: number;
  height: number;
} {
  const [width, height] =
    kind === "text"
      ? [size, lineHeight(size)]
      : kind === "brace"
        ? [8, 16]
        : kind === "bar"
          ? [4, 4]
          : kind === "start" || kind === "end"
            ? [8, 8]
            : kind === "actor"
              ? [24, 48]
              : kind === "lifeline"
                ? [40, LIFE + 20]
                : kind === "lanes" || kind === "class" || kind === "entity"
                  ? [80, 60]
                  : [16, 16];
  return turn === 90 || turn === 270
    ? { width: height, height: width }
    : { width, height };
}

/** The side a side is on after a quarter turn clockwise, once or more. */
export const turnedSide = (side: Side, turn: Turn): Side =>
  ROUND_SIDES[(ROUND_SIDES.indexOf(side) + turn / 90) % 4]!;
const ROUND_SIDES: readonly Side[] = ["top", "right", "bottom", "left"];
/** The same for a place on that side: `at` counts from the left and from the top. */
export const turnedAt = (side: Side, at: number, turn: Turn): number => {
  const flips = turn === 180 || (turn === 90 ? isLevel(side) : !isLevel(side));
  return flips ? 1 - at : at;
};

/** Where an arrow leaves or reaches a side of a shape, `at` along it from 0 to 1. */
export function onSide(shape: Shape, side: Side, at = 0.5): Point {
  const { x, y, width, height } = shape;
  const { x: cx, y: cy } = middle(shape);
  if (shape.kind === "brace") {
    const { turn } = shape;
    const own = turn ? turnedSide(side, (360 - turn) as Turn) : side;
    const level = levelBox(shape);
    const right = level.x + level.width;
    const place = {
      left: { x: level.x, y: cy },
      right: { x: right, y: cy },
      top: { x: right, y: level.y },
      bottom: { x: right, y: level.y + level.height },
    }[own];
    return turn ? turned(place, middle(shape), turn) : place;
  }
  // Messages come to its line, not to its box.
  if (shape.kind === "lifeline" && isLevel(side)) return { x: cx, y: y + height * at };
  if (shape.kind === "lifeline" && side === "bottom") return { x: cx, y: y + height };
  const edge = hullOf(shape);
  // From outside, straight in: the edge isn't at the box everywhere.
  const inside = Math.min(0.999, Math.max(0.001, at));
  const from = isLevel(side)
    ? { x: cx, y: y + height * inside }
    : { x: x + width * inside, y: cy };
  const to =
    side === "top"
      ? { x: from.x, y: y - 1 }
      : side === "bottom"
        ? { x: from.x, y: y + height + 1 }
        : side === "left"
          ? { x: x - 1, y: from.y }
          : { x: x + width + 1, y: from.y };
  const far = isLevel(side)
    ? { x: side === "left" ? x + width + 1 : x - 1, y: from.y }
    : { x: from.x, y: side === "top" ? y + height + 1 : y - 1 };
  return crossing(edge, far, to) ?? { x: to.x, y: to.y };
}

/** Where a line from a shape's middle to `to` crosses its edge. */
export function towards(shape: Shape, to: Point): Point {
  const from = middle(shape);
  if (shape.kind === "brace")
    return onSide(shape, shape.turn ? turnedSide("left", shape.turn) : "left");
  return crossing(hullOf(shape), from, to) ?? from;
}

/** What of a shape, or of one of its rows, lights up when an arrow would end on it. */
export const targetPath = (shape: Shape, row?: number): Path => {
  if (row !== undefined && hasGrid(shape))
    return square({ ...boxOfCell(shape, { row, column: 0 }), width: shape.width });
  const { edge, hull } = outline(shape);
  if (shape.kind !== "lifeline") return hull ?? edge;
  const { x, y, width, height } = shape;
  return [...edge, ["M", x + width / 2, y + LIFE], ["L", x + width / 2, y + height]];
};
