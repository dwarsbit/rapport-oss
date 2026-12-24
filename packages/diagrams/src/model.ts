import { sourceOf } from "./svg";

/** What a diagram is made of. docs/format.md describes it as the files hold it. */

export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  width: number;
  height: number;
}

export const SHAPE_KINDS = [
  "rectangle",
  "rounded",
  "pill",
  "ellipse",
  "diamond",
  "triangle",
  "parallelogram",
  "hexagon",
  "cylinder",
  "document",
  "brace",
  "frame",
  "text",
  "picture",
] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
/** The ones you draw on the sheet. A picture comes from a file. */
export type DrawnKind = Exclude<ShapeKind, "picture">;
export const DRAWN_KINDS = SHAPE_KINDS.filter(
  (kind): kind is DrawnKind => kind !== "picture",
);

export const COLORS = [
  "white",
  "gray",
  "petrol",
  "ochre",
  "rust",
  "plum",
  "moss",
  "slate",
  "raspberry",
] as const;
export type ColorName = (typeof COLORS)[number];

/** Colors someone picked themselves, as `#rrggbb`. */
export interface OwnColor {
  /** Null shows what is behind the shape. */
  fill: string | null;
  line: string;
}
export type Color = ColorName | OwnColor;

export const FONTS = ["sans", "serif", "mono"] as const;
export type FontName = (typeof FONTS)[number];

export const LINE_WIDTHS = [1, 1.5, 3] as const;
export const LINE_STYLES = ["solid", "dashed", "dotted"] as const;
export type LineStyle = (typeof LINE_STYLES)[number];

export const ALIGNS = ["left", "center", "right"] as const;
export type Align = (typeof ALIGNS)[number];

/** Small letters: above the others, as the 2 of R², or below them, as the index of β₁. */
export const SMALLS = ["up", "down"] as const;
export type Small = (typeof SMALLS)[number];

/** How a piece of text looks. */
export interface TextStyle {
  bold?: boolean;
  italic?: boolean;
  small?: Small;
}
/** A piece of text in one style. A new line is a `\n` in it. */
export interface Run extends TextStyle {
  text: string;
  /** The LaTeX of a formula. Then it has no `text`, and no style. */
  formula?: string;
}

/** The style alone, without what is as usual. */
export const styleFields = ({ bold, italic, small }: TextStyle): TextStyle => ({
  ...(bold ? { bold: true } : {}),
  ...(italic ? { italic: true } : {}),
  ...(small ? { small } : {}),
});
export const sameStyle = (one: TextStyle, other: TextStyle): boolean =>
  Boolean(one.bold) === Boolean(other.bold) &&
  Boolean(one.italic) === Boolean(other.italic) &&
  one.small === other.small;

interface Common {
  id: string;
  color: Color;
  lineWidth: number;
  lineStyle: LineStyle;
  /** What it says: in a shape, or beside a line. */
  text: Run[];
  font: FontName;
  size: number;
  /** The groups it is in, the innermost first. */
  groups: string[];
}

export const SIDES = ["top", "right", "bottom", "left"] as const;
export type Side = (typeof SIDES)[number];

/** The shape a picture is cut to. A circle keeps its box square. */
export const MASKS = ["rectangle", "rounded", "circle"] as const;
export type Mask = (typeof MASKS)[number];

/** A picture's pixels, and what of them shows. Its box on the sheet is the shape's own. */
export interface Picture {
  /** The pixels, as `data:image/png;base64,…` or `data:image/jpeg;base64,…`. */
  src: string;
  /** How many pixels it has. */
  width: number;
  height: number;
  /** The part that shows, in its own pixels. Null shows all of it. */
  crop: Box | null;
  mask: Mask;
  /** What is on it, for people who can't see it. */
  description: string;
  /** What a text calls it: the "a" of Figure 2a. Empty for none. */
  letter: string;
  labels: Spot[];
  show: LabelView;
}

/** How labels show: words beside the picture, numbers with a list below it, or words on it. */
export const LABEL_VIEWS = ["lines", "numbers", "words"] as const;
export type LabelView = (typeof LABEL_VIEWS)[number];

/** A label on a picture: a place in its own pixels, and what is there. */
export interface Spot extends Point {
  text: Run[];
  /**
   * Where someone put its words beside the picture: how far along a side, from 0 to 1 and a little
   * past it, and how far from it. We choose when it isn't given.
   */
  to?: { side: Side; at: number; off: number };
}

export interface Shape extends Common, Box {
  kind: ShapeKind;
  align: Align;
  /** A text on its own that keeps its width, so its lines wrap. Else it is as wide as its text. */
  wraps?: boolean;
  /** Every `picture` has one, and nothing else does. Its `text` is the caption below it. */
  picture?: Picture;
}

/** An arrow's end on a shape. Without a side, it goes where the other end is. */
export interface OnShape {
  shape: string;
  side?: Side;
  /** How far along that side, from 0 to 1. Half way when it isn't given. */
  at?: number;
}
/** An arrow's end on the empty sheet. */
export interface OnSheet extends Point {
  side?: Side;
}
export type End = OnShape | OnSheet;

export const ROUTES = ["straight", "corners", "curved"] as const;
export type Route = (typeof ROUTES)[number];

export const HEADS = ["none", "open", "filled", "dot"] as const;
export type Head = (typeof HEADS)[number];

export interface Arrow extends Common {
  kind: "arrow";
  from: End;
  to: End;
  route: Route;
  startHead: Head;
  endHead: Head;
  /** Where a straight or curved line passes through. */
  through: Point[];
  /**
   * Where the inner parts of a line with corners are: by turns a height (y) and a place from the
   * left (x), starting with the one the first side asks for. Empty when we choose.
   */
  tracks: number[];
  /** Where the label is, from 0 (the start) to 1. */
  labelAt: number;
}

export type Item = Shape | Arrow;

/** A drawing: its items, the ones at the back first. */
export interface Drawing {
  items: readonly Item[];
}

export const EMPTY: Drawing = { items: [] };

export const isArrow = (item: Item): item is Arrow => item.kind === "arrow";
export const isShape = (item: Item): item is Shape => item.kind !== "arrow";
/** A shape that holds a picture. */
export type PictureShape = Shape & { picture: Picture };
export const isPicture = (item: Item): item is PictureShape =>
  item.kind === "picture" && item.picture !== undefined;
export const onShape = (end: End): end is OnShape => "shape" in end;

/** Every text an item has: its own, and those of the labels on a picture. */
export const textsOf = (item: Item): (readonly Run[])[] => [
  item.text,
  ...(isPicture(item) ? item.picture.labels.map(({ text }) => text) : []),
];

/** The words, with a formula between dollar signs: the way it is typed. */
export const textOf = (runs: readonly Run[]): string =>
  runs.map(({ text, formula }) => (formula ? `$${formula}$` : text)).join("");

export const DEFAULT_SIZE = 14;
export const LABEL_SIZE = 13;
const LEAST_SIZE = 6;
const MOST_SIZE = 200;
/** Far past any drawing, and still exact. */
const FARTHEST = 1_000_000;

export const newId = (): string => {
  const letters = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (byte) => letters[byte % letters.length],
  ).join("");
};

/** The size a shape gets when you click instead of dragging. */
export const SIZES: Record<ShapeKind, readonly [number, number]> = {
  rectangle: [140, 60],
  rounded: [140, 60],
  pill: [140, 48],
  ellipse: [140, 70],
  diamond: [140, 80],
  triangle: [120, 100],
  parallelogram: [150, 60],
  hexagon: [140, 70],
  cylinder: [100, 100],
  document: [130, 80],
  brace: [24, 120],
  frame: [320, 220],
  text: [40, 20],
  picture: [420, 280],
};

export const newShape = (
  kind: ShapeKind,
  { x, y, width, height }: Box,
  style: Partial<Omit<Shape, "kind" | "id">> = {},
): Shape => ({
  color: "white",
  // A picture has no border until someone gives it one.
  lineWidth: kind === "picture" ? 0 : 1.5,
  lineStyle: kind === "frame" ? "dashed" : "solid",
  text: [],
  font: "sans",
  size: kind === "picture" ? LABEL_SIZE : DEFAULT_SIZE,
  align: kind === "frame" || kind === "text" ? "left" : "center",
  groups: [],
  ...style,
  x,
  y,
  width,
  height,
  kind,
  id: newId(),
});

export const newPicture = (
  picture: Pick<Picture, "src" | "width" | "height"> & Partial<Picture>,
  box: Box,
  style: Partial<Omit<Shape, "kind" | "id">> = {},
): PictureShape => ({
  ...newShape("picture", box, style),
  picture: {
    crop: null,
    mask: "rectangle",
    description: "",
    letter: "",
    labels: [],
    show: "lines",
    ...picture,
  },
});

export const newArrow = (
  from: End,
  to: End,
  style: Partial<Omit<Arrow, "kind" | "id">> = {},
): Arrow => ({
  color: "white",
  lineWidth: 1.5,
  lineStyle: "solid",
  text: [],
  font: "sans",
  size: LABEL_SIZE,
  groups: [],
  route: "corners",
  startHead: "none",
  endHead: "filled",
  through: [],
  tracks: [],
  labelAt: 0.5,
  ...style,
  from,
  to,
  kind: "arrow",
  id: newId(),
});

/* ---------- The file ---------- */

/** The newest version of the format we read. */
export const VERSION = 3;

/** The first version that has everything in a drawing: older apps open what they can show. */
const versionOf = ({ items }: Drawing): number =>
  items.some(isPicture)
    ? 3
    : items.some(({ text }) => text.some(({ small, formula }) => small || formula))
      ? 2
      : 1;

/** The file was written by a later version of the format than this app knows. */
export class NewerFormat extends Error {}

/** Two decimals for places on the sheet, four for a part of a side or a line. */
const round = (value: number, name: string) => {
  const by = name === "at" || name === "labelAt" ? 10_000 : 100;
  return Math.round(value * by) / by;
};

/** A drawing as the files hold it: what is as usual is left out, so the file stays short. */
export function toJson(drawing: Drawing): string {
  /** Which item has these pixels already: a second one only names it. */
  const holders = new Map<string, string>();
  const written = drawing.items.map((item) => {
    const usual: Item = isArrow(item)
      ? newArrow(item.from, item.to)
      : newShape(item.kind, item);
    const fields = Object.entries(item).flatMap(([name, value]) => {
      const always = ["id", "kind", "x", "y", "width", "height", "from", "to"];
      const known = (usual as unknown as Record<string, unknown>)[name];
      if (!always.includes(name) && JSON.stringify(known) === JSON.stringify(value))
        return [];
      if (name === "text") return [[name, shortText(value as Run[])] as const];
      if (name === "picture")
        return [[name, shortPicture(value as Picture, item.id, holders)] as const];
      return [[name, value] as const];
    });
    return Object.fromEntries(fields);
  });
  return JSON.stringify(
    { version: versionOf(drawing), items: written },
    (name, value: unknown) => (typeof value === "number" ? round(value, name) : value),
  );
}

/** Text in the usual style is only its words. */
const shortText = (runs: Run[]): string | (string | Partial<Run>)[] => {
  const short = runs.map((run) =>
    run.formula
      ? { formula: run.formula }
      : sameStyle(run, {})
        ? run.text
        : { text: run.text, ...styleFields(run) },
  );
  return short.every((run) => typeof run === "string") ? short.join("") : short;
};

/** A picture without what is as usual. */
const shortPicture = (
  { src, crop, mask, description, letter, labels, show, ...picture }: Picture,
  id: string,
  holders: Map<string, string>,
) => ({
  src: holders.has(src) ? `@${holders.get(src)}` : (holders.set(src, id), src),
  ...picture,
  ...(crop ? { crop } : {}),
  ...(mask === "rectangle" ? {} : { mask }),
  ...(description ? { description } : {}),
  ...(letter ? { letter } : {}),
  ...(labels.length
    ? { labels: labels.map((label) => ({ ...label, text: shortText(label.text) })) }
    : {}),
  ...(show === "lines" ? {} : { show }),
});

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Reads a drawing. The file may come from anyone, so nothing in it is trusted: what isn't as the
 * format says is left out or gets its usual value. Null when it isn't a drawing at all.
 */
export function fromJson(json: string): Drawing | null {
  let file: unknown;
  try {
    file = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isFields(file) || !Array.isArray(file.items)) return null;
  if (typeof file.version !== "number") return null;
  if (file.version > VERSION)
    throw new NewerFormat(`Version ${file.version} of the format is newer than ours.`);
  const ids = new Set<string>();
  const items: Item[] = [];
  const pixels = new Map<string, string>();
  for (const fields of file.items as unknown[]) {
    if (!isFields(fields)) continue;
    const item =
      fields.kind === "arrow" ? readArrow(fields) : readShape(fields, pixels);
    if (!item || ids.has(item.id)) continue;
    ids.add(item.id);
    if (isPicture(item)) pixels.set(item.id, item.picture.src);
    items.push(item);
  }
  return whole({ items });
}

/**
 * The drawing in a diagram's file or in its JSON; null when there is none. Throws `NewerFormat` for
 * one this app is too old for.
 */
export const openDrawing = (source: string): Drawing | null =>
  fromJson(sourceOf(source) ?? source);

/** Arrows to a shape that isn't there would have no place: they go. */
export function whole(drawing: Drawing): Drawing {
  const shapes = new Set(drawing.items.filter(isShape).map(({ id }) => id));
  const held = (end: End) => !onShape(end) || shapes.has(end.shape);
  const items = drawing.items.filter(
    (item) => isShape(item) || (held(item.from) && held(item.to)),
  );
  return items.length === drawing.items.length ? drawing : { items };
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= FARTHEST;
const oneOf = <T>(all: readonly T[], value: unknown): T | undefined =>
  all.find((one) => one === value);
const readId = (value: unknown): string | null =>
  typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : null;
const readHex = (value: unknown): string | null =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : null;

function readColor(value: unknown): Color | undefined {
  if (typeof value === "string") return oneOf(COLORS, value);
  if (!isFields(value)) return undefined;
  const line = readHex(value.line);
  return line ? { fill: readHex(value.fill), line } : undefined;
}

export function readText(value: unknown): Run[] {
  const all = typeof value === "string" ? [value] : Array.isArray(value) ? value : [];
  return tidyText(
    (all as unknown[]).flatMap((run): Run[] => {
      if (typeof run === "string") return [{ text: run }];
      if (!isFields(run)) return [];
      if (typeof run.formula === "string") return [{ text: "", formula: run.formula }];
      if (typeof run.text !== "string") return [];
      const small = oneOf(SMALLS, run.small);
      return [
        {
          text: run.text,
          ...styleFields({ bold: run.bold === true, italic: run.italic === true }),
          ...(small ? { small } : {}),
        },
      ];
    }),
  );
}

/** The longest LaTeX of one formula. */
export const MOST_TEX = 1000;

/** Without what XML can't hold and no font writes. */
const writable = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    // eslint-disable-next-line no-control-regex -- XML can't hold these.
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\ufffe\uffff]/g, "")
    .replace(
      /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,
      "",
    );

/** Joins pieces of the same style, and leaves out empty ones and what no font writes. */
export function tidyText(runs: readonly Run[]): Run[] {
  const tidy: Run[] = [];
  for (const run of runs) {
    if (run.formula !== undefined) {
      const formula = writable(run.formula.slice(0, MOST_TEX))
        .replaceAll("\n", " ")
        .trim();
      if (formula) tidy.push({ text: "", formula });
      continue;
    }
    const kept = writable(run.text);
    if (!kept) continue;
    const last = tidy.at(-1);
    if (last && !last.formula && sameStyle(last, run)) last.text += kept;
    else tidy.push({ text: kept, ...styleFields(run) });
  }
  return tidy;
}

/** What shapes and arrows have in common, without what isn't as it should be. */
function readCommon(fields: Fields): Partial<Common> {
  const common: Partial<Common> = {
    color: readColor(fields.color),
    lineStyle: oneOf(LINE_STYLES, fields.lineStyle),
    font: oneOf(FONTS, fields.font),
    text: readText(fields.text),
  };
  if (isNumber(fields.lineWidth) && fields.lineWidth >= 0)
    common.lineWidth = Math.min(fields.lineWidth, 20);
  if (isNumber(fields.size))
    common.size = Math.min(MOST_SIZE, Math.max(LEAST_SIZE, fields.size));
  if (Array.isArray(fields.groups))
    common.groups = fields.groups.flatMap((id) => readId(id) ?? []);
  return common;
}

/** Without the fields that weren't there, so the usual ones stay. */
const given = <T extends object>(fields: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Partial<T>;

function readShape(fields: Fields, pixels: ReadonlyMap<string, string>): Shape | null {
  const id = readId(fields.id);
  const kind = oneOf(SHAPE_KINDS, fields.kind);
  const { x, y, width, height } = fields;
  if (!id || !kind || !isNumber(x) || !isNumber(y)) return null;
  if (!isNumber(width) || !isNumber(height) || width <= 0 || height <= 0) return null;
  const picture = kind === "picture" ? readPicture(fields.picture, pixels) : undefined;
  if (picture === null) return null;
  const read = given({
    ...readCommon(fields),
    align: oneOf(ALIGNS, fields.align),
    wraps: fields.wraps === true ? true : undefined,
  });
  return {
    ...newShape(kind, { x, y, width, height }, read),
    id,
    ...(picture ? { picture } : {}),
  };
}

/** Only pixels, and only in the two kinds every program shows: never an address to load. */
const PIXELS = /^data:image\/(?:png|jpeg);base64,/;
export const isPixels = (src: string): boolean => {
  const start = PIXELS.exec(src)?.[0].length;
  return (
    start !== undefined &&
    src.length > start &&
    !/[^A-Za-z\d+/=]/.test(src.slice(start))
  );
};
/** The most pixels a side of a picture may have. */
const MOST_PIXELS = 20_000;

function readPicture(
  value: unknown,
  pixels: ReadonlyMap<string, string>,
): Picture | null {
  if (!isFields(value) || typeof value.src !== "string") return null;
  const { width, height } = value;
  const known = value.src.startsWith("@") ? pixels.get(value.src.slice(1)) : undefined;
  const src = known ?? value.src;
  const isSide = (side: unknown): side is number =>
    isNumber(side) && Number.isInteger(side) && side > 0 && side <= MOST_PIXELS;
  if (!isSide(width) || !isSide(height) || !(known || isPixels(src))) return null;
  return {
    src,
    width,
    height,
    crop: readCrop(value.crop, width, height),
    mask: oneOf(MASKS, value.mask) ?? "rectangle",
    description: readWords(value.description, MOST_DESCRIPTION),
    letter: readWords(value.letter, MOST_LETTER).replaceAll("\n", ""),
    labels: readLabels(value.labels, width, height),
    show: oneOf(LABEL_VIEWS, value.show) ?? "lines",
  };
}

/** The longest description and letter of a picture, and the most labels on it. */
export const MOST_DESCRIPTION = 2000;
const MOST_LETTER = 8;
export const MOST_LABELS = 200;

const readWords = (value: unknown, most: number): string =>
  typeof value === "string" ? writable(value.slice(0, most)) : "";

function readLabels(value: unknown, width: number, height: number): Spot[] {
  if (!Array.isArray(value)) return [];
  return (value as unknown[]).slice(0, MOST_LABELS).flatMap((label): Spot[] => {
    if (!isFields(label)) return [];
    const { x, y } = label;
    const text = readText(label.text);
    if (!isNumber(x) || !isNumber(y) || !text.length) return [];
    if (x < 0 || y < 0 || x > width || y > height) return [];
    const to = readTo(label.to);
    return [{ x, y, text, ...(to ? { to } : {}) }];
  });
}

function readTo(value: unknown): Spot["to"] | null {
  if (!isFields(value)) return null;
  const { at, off } = value;
  const side = oneOf(SIDES, value.side);
  if (!side || !isNumber(at) || !isNumber(off)) return null;
  // Nothing is so far from a picture that it isn't seen to be about it.
  return {
    side,
    at: Math.min(2, Math.max(-1, at)),
    off: Math.min(2000, Math.max(0, off)),
  };
}

/** The part of a picture that shows, kept inside it. */
function readCrop(value: unknown, width: number, height: number): Box | null {
  if (!isFields(value)) return null;
  const { x, y, width: w, height: h } = value;
  if (!isNumber(x) || !isNumber(y) || !isNumber(w) || !isNumber(h)) return null;
  const [left, top] = [Math.max(0, x), Math.max(0, y)];
  const [right, bottom] = [Math.min(width, x + w), Math.min(height, y + h)];
  if (right - left < 1 || bottom - top < 1) return null;
  const all = !left && !top && right === width && bottom === height;
  return all ? null : { x: left, y: top, width: right - left, height: bottom - top };
}

function readEnd(value: unknown): End | null {
  if (!isFields(value)) return null;
  const side = oneOf(SIDES, value.side);
  const shape = readId(value.shape);
  if (shape) {
    const at = isNumber(value.at) ? Math.min(1, Math.max(0, value.at)) : undefined;
    return { shape, ...given({ side, at: side ? at : undefined }) };
  }
  const { x, y } = value;
  return isNumber(x) && isNumber(y) ? { x, y, ...given({ side }) } : null;
}

function readArrow(fields: Fields): Arrow | null {
  const id = readId(fields.id);
  const [from, to] = [readEnd(fields.from), readEnd(fields.to)];
  if (!id || !from || !to) return null;
  const all = (value: unknown) => (Array.isArray(value) ? (value as unknown[]) : []);
  const read = given({
    ...readCommon(fields),
    route: oneOf(ROUTES, fields.route),
    startHead: oneOf(HEADS, fields.startHead),
    endHead: oneOf(HEADS, fields.endHead),
    through: all(fields.through)
      .slice(0, 100)
      .flatMap((point) =>
        isFields(point) && isNumber(point.x) && isNumber(point.y)
          ? [{ x: point.x, y: point.y }]
          : [],
      ),
    tracks: all(fields.tracks).slice(0, 20).filter(isNumber),
    labelAt: isNumber(fields.labelAt)
      ? Math.min(1, Math.max(0, fields.labelAt))
      : undefined,
  });
  return { ...newArrow(from, to, read), id };
}
