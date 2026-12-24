import { crossing, isLevel, middle, outlineOf, polygon, type Path } from "./geometry";
import { labelsOf } from "./labels";
import {
  isPicture,
  type Box,
  type Point,
  type Shape,
  type ShapeKind,
  type Side,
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

export interface Outline {
  /** The edge: filled, and where arrows end. */
  edge: Path;
  /** Lines on it that aren't filled, such as the lid of a cylinder. */
  extra?: Path;
  /** The edge is a line, with nothing inside. */
  open?: boolean;
}

/** The shape's own lines. */
export function outline(kind: ShapeKind, box: Box): Outline {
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
    case "rectangle":
    case "frame":
    case "text":
    case "picture":
      return {
        edge: polygon([
          [x, y],
          [right, y],
          [right, bottom],
          [x, bottom],
        ]),
      };
  }
}

const MASK_KIND = {
  rectangle: "rectangle",
  rounded: "rounded",
  circle: "ellipse",
} as const;
/** The lines of a shape as it is: a picture has those of what it is cut to. */
export const outlineOfShape = (shape: Shape): Outline =>
  outline(shape.picture ? MASK_KIND[shape.picture.mask] : shape.kind, shape);

/** The room between a shape's edge and its text. */
export const PADDING = 10;

/** Where a shape's text goes: the largest box that fits inside its edge, more or less. */
export function textBox(shape: Shape): Box {
  const { kind, x, y, width, height } = shape;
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
      return inset(slant(shape) * 0.75 + 4, 6);
    case "pill":
      return inset(Math.min(height / 2, width / 4), 4);
    case "cylinder":
      return inset(PADDING, lid(shape) + 2, PADDING, lid(shape) / 2);
    case "document":
      return inset(PADDING, 6, PADDING, wave(shape) + 2);
    case "brace":
      // Its text stands beside its point, not in it.
      return { x: x - 8 - BRACE_TEXT, y, width: BRACE_TEXT, height };
    case "frame":
      return inset(PADDING, 8);
    case "picture":
      return {
        x,
        y: (isPicture(shape) ? labelsOf(shape).bottom : y + height) + CAPTION_GAP,
        width,
        height: 0,
      };
    default:
      return inset(PADDING, 6);
  }
}
/** Between a picture, or the list of its labels, and the caption below it. */
const CAPTION_GAP = 8;
/** The most room the text beside a brace gets before it wraps. */
const BRACE_TEXT = 160;

/** A shape's text in lines, and where its block starts. */
export function textIn(shape: Shape): { lines: Line[]; box: Box } {
  const room = textBox(shape);
  const { kind, text, font, size } = shape;
  const most = kind === "text" && !shape.wraps ? Infinity : room.width;
  const lines = text.length ? layOut(text, font, size, most) : [];
  const { height } = sizeOf(lines);
  const top =
    kind === "frame" || kind === "picture"
      ? room.y
      : room.y + (room.height - height) / 2;
  return { lines, box: { ...room, y: top, height } };
}

/** The shape, made high enough for its text. A text on its own gets its text's size. */
export function fitted(shape: Shape): Shape {
  const { kind, text, font, size } = shape;
  if (kind === "text") {
    const lines = layOut(text, font, size, shape.wraps ? shape.width : Infinity);
    const { width, height } = sizeOf(lines);
    if (shape.wraps) return height === shape.height ? shape : { ...shape, height };
    const wide = Math.max(4, Math.ceil(width));
    // It grows to the side it isn't aligned to.
    const by = wide - shape.width;
    const x = shape.align === "left" ? 0 : shape.align === "right" ? by : by / 2;
    return by === 0 && height === shape.height
      ? shape
      : { ...shape, x: shape.x - x, width: wide, height };
  }
  if (kind === "brace" || kind === "picture" || !text.length) return shape;
  const room = textBox(shape);
  const { height } = sizeOf(layOut(text, font, size, room.width));
  if (height <= room.height + 0.5) return shape;
  // In a diamond or an ellipse only part of the extra height is room for text.
  let low = shape.height;
  let high = shape.height + (height - room.height) * 4 + 40;
  for (let i = 0; i < 12; i++) {
    const middle = (low + high) / 2;
    const tried = textBox({ ...shape, height: middle });
    const needs = sizeOf(layOut(text, font, size, tried.width)).height;
    if (tried.height >= needs) high = middle;
    else low = middle;
  }
  return { ...shape, height: Math.ceil(high) };
}

/** The least size a shape can get by dragging. */
export const leastSize = ({ kind, size }: Shape): { width: number; height: number } =>
  kind === "text"
    ? { width: size, height: lineHeight(size) }
    : { width: kind === "brace" ? 8 : 16, height: 16 };

/** Where an arrow leaves or reaches a side of a shape, `at` along it from 0 to 1. */
export function onSide(shape: Shape, side: Side, at = 0.5): Point {
  const { x, y, width, height } = shape;
  const { x: cx, y: cy } = middle(shape);
  if (shape.kind === "brace") {
    if (side === "left") return { x, y: cy };
    if (side === "right") return { x: x + width, y: cy };
    return { x: x + width, y: side === "top" ? y : y + height };
  }
  const edge = outlineOf(outlineOfShape(shape).edge);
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
  if (shape.kind === "brace") return onSide(shape, "left");
  return crossing(outlineOf(outlineOfShape(shape).edge), from, to) ?? from;
}
