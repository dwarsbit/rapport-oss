import type { Color, FontName, Head, LineStyle, ShapeKind } from "../model";
import { brightness, paintOf } from "../paint";
import { KIND, number, type Style } from "./cells";

/** Their kinds of shapes that are one of ours too. */
const KINDS = new Map<string, ShapeKind>(
  Object.entries({
    "": "rectangle",
    rect: "rectangle",
    rectangle: "rectangle",
    label: "rectangle",
    ext: "rectangle",
    group: "rectangle",
    partialRectangle: "rectangle",
    tableRow: "rectangle",
    ellipse: "ellipse",
    doubleEllipse: "ellipse",
    rhombus: "diamond",
    triangle: "triangle",
    parallelogram: "parallelogram",
    hexagon: "hexagon",
    cylinder: "cylinder",
    cylinder2: "cylinder",
    cylinder3: "cylinder",
    datastore: "cylinder",
    document: "document",
    curlyBracket: "brace",
    text: "text",
    trapezoid: "trapezoid",
    cube: "cube",
    cloud: "cloud",
    callout: "callout",
    step: "chevron",
    singleArrow: "blockArrow",
    process: "subprocess",
    process2: "subprocess",
    manualInput: "manualInput",
    note: "note",
    note2: "note",
    folder: "package",
    component: "component",
    module: "component",
    umlActor: "actor",
    actor: "actor",
    umlLifeline: "lifeline",
    startState: "start",
    endState: "end",
    "mxgraph.flowchart.predefined_process": "subprocess",
    "mxgraph.flowchart.manual_input": "manualInput",
    "mxgraph.flowchart.manual_operation": "trapezoid",
    "mxgraph.flowchart.decision": "diamond",
    "mxgraph.flowchart.terminator": "pill",
    "mxgraph.flowchart.start_1": "ellipse",
    "mxgraph.flowchart.start_2": "ellipse",
    "mxgraph.flowchart.on-page_reference": "ellipse",
    "mxgraph.flowchart.process": "rectangle",
    "mxgraph.flowchart.data": "parallelogram",
    "mxgraph.flowchart.document": "document",
    "mxgraph.flowchart.document2": "document",
    "mxgraph.flowchart.database": "cylinder",
    "mxgraph.flowchart.preparation": "hexagon",
  } as const),
);

export const kindName = (style: Style): string =>
  style.get("shape") ?? style.get(KIND) ?? "";

/** All of it is a picture. A box with a text can have a small one in it as well. */
export const isPicture = (style: Style): boolean =>
  kindName(style) === "image" ||
  (style.has("image") && !["label", "swimlane"].includes(kindName(style)));
/** A box with a title along one side. */
export const isLane = (style: Style): boolean =>
  /^(?:swimlane|table)$/.test(kindName(style));

/** Null for a shape we don't have. */
export function kindOf(style: Style): ShapeKind | null {
  const kind = KINDS.get(kindName(style)) ?? null;
  // A text with a color or a line around it is a box.
  if (kind === "text" && paints(style).some((color) => color !== null))
    return "rectangle";
  if (kind !== "rectangle" || style.get("rounded") !== "1") return kind;
  // How round its corners are, in parts of its size.
  return number(style.get("arcSize"), 12) >= 40 ? "pill" : "rounded";
}

/** Where its text is from top to bottom. */
export const uprightOf = (style: Style): "top" | "middle" | "bottom" => {
  const at = style.get("verticalAlign");
  if (at === "top" || at === "middle" || at === "bottom") return at;
  return kindName(style) === "text" ? "top" : "middle";
};

/** A shape that looks the same when it is turned a quarter, in a box that is turned too. */
export const isEven = (kind: ShapeKind): boolean =>
  ["rectangle", "rounded", "pill", "ellipse", "diamond", "frame"].includes(kind);

const DIRECTIONS = ["east", "south", "west", "north"];
/** Shapes that are the same when their top and bottom change places, and the other way around. */
const LEVEL: readonly ShapeKind[] = ["chevron", "blockArrow", "brace", "triangle"];
const UPRIGHT: readonly ShapeKind[] = [
  "trapezoid",
  "cylinder",
  "actor",
  "start",
  "end",
];

/**
 * How far a shape and its text are turned, in degrees clockwise: a direction turns the shape
 * alone. Null for a shape that is mirrored in a way ours can't be, or stands askew.
 */
export function turnsOf(
  style: Style,
  kind: ShapeKind,
): { shape: number; text: number } | null {
  const around = (turn: number) => ((turn % 360) + 360) % 360;
  const rotation = around(Math.round(number(style.get("rotation"))));
  if (rotation % 90) return null;
  const direction = style.get("direction");
  const [across, down] = ["flipH", "flipV"].map((name) => style.get(name) === "1");
  let turn = Math.max(0, DIRECTIONS.indexOf(direction ?? "east")) * 90;
  if ((across || down) && !isEven(kind)) {
    if (turn) return null;
    if (LEVEL.includes(kind)) turn = across ? 180 : 0;
    else if (UPRIGHT.includes(kind)) turn = down ? 180 : 0;
    else return null;
  }
  // A triangle of theirs points to the right, and this one is wide at its top.
  if (kind === "triangle") turn += 90;
  if (kindName(style) === "mxgraph.flowchart.manual_operation") turn += 180;
  return {
    shape: isEven(kind) ? 0 : around(turn + rotation),
    text: around(rotation + (style.get("horizontal") === "0" ? 270 : 0)),
  };
}

const HEADS = new Map<string, Head>(
  Object.entries({
    none: "none",
    classic: "filled",
    classicThin: "filled",
    block: "filled",
    blockThin: "filled",
    open: "open",
    openThin: "open",
    oval: "dot",
    diamond: "diamond",
    diamondThin: "diamond",
    ERmandOne: "one",
    ERzeroToOne: "zeroOne",
    ERoneToMany: "oneMany",
    ERzeroToMany: "zeroMany",
  } as const),
);
/** The same ones when they aren't filled. */
const HOLLOW = new Map<string, Head>(
  Object.entries({
    block: "triangle",
    blockThin: "triangle",
    diamond: "diamondOpen",
    diamondThin: "diamondOpen",
  } as const),
);

/** Our arrowhead that is closest to theirs, and whether it is the same. */
export function headOf(
  style: Style,
  end: "start" | "end",
): { head: Head; same: boolean } {
  const name = style.get(`${end}Arrow`) ?? (end === "end" ? "classic" : "none");
  const known = HEADS.get(name);
  const empty = style.get(`${end}Fill`) === "0";
  const hollow = empty ? HOLLOW.get(name) : undefined;
  if (hollow) return { head: hollow, same: true };
  if (known) {
    const fills = known === "filled" || known === "dot";
    return { head: known, same: !(empty && fills) };
  }
  return {
    head: name === "ERmany" ? "oneMany" : /^ER/.test(name) ? "one" : "filled",
    same: false,
  };
}

/**
 * `#dae8fc`, `#fff` or `light-dark(#dae8fc, #1d293b)`, of which we take the light one. Null for
 * none, undefined for the usual color.
 */
export function readColor(value: string | undefined): string | null | undefined {
  if (value === "none") return null;
  const hex = /#([\da-f]{6}|[\da-f]{3})\b/i.exec(value ?? "")?.[1]?.toLowerCase();
  if (!hex) return undefined;
  return `#${hex.length === 3 ? hex.replace(/./g, "$&$&") : hex}`;
}

/** Black, which we draw with the color of our own ink: it turns light on a dark sheet. */
const isInk = (color: string | null | undefined) =>
  color === undefined || color === "#000000";

/** The color of a line or a text on its own. */
export const inkColor = (value: string | undefined): Color => {
  const line = readColor(value);
  return !line || isInk(line) ? "white" : { fill: null, line };
};

/** Its fill and its line. A text has neither unless it says so. */
function paints(style: Style) {
  const usual = kindName(style) === "text" ? null : undefined;
  const color = (name: string) =>
    style.has(name) ? readColor(style.get(name)) : usual;
  return [color("fillColor"), color("strokeColor")] as const;
}

/** Nothing of it shows but its text. */
export const isUnseen = (style: Style): boolean =>
  kindName(style) === "group" || paints(style).every((color) => color === null);

/** The colors of a shape and how wide its line is: 0 when it has none. */
export function paintFor(style: Style): { color: Color; lineWidth: number } {
  const [fill, line] = paints(style);
  const lineWidth = line === null ? 0 : number(style.get("strokeWidth"), 1);
  // Black on white is our white.
  if ((fill === undefined || fill === "#ffffff") && (line === null || isInk(line)))
    return { color: "white", lineWidth };
  return {
    color: {
      fill: fill === undefined ? "#ffffff" : fill,
      line: line ?? fill ?? "#000000",
    },
    lineWidth,
  };
}

/** A color of text that is clearly another one than we give it on this shape. */
export function losesInk(style: Style, on: Color): boolean {
  const ink = readColor(style.get("fontColor"));
  if (!ink) return false;
  const parts = [1, 3, 5].map((at) => parseInt(ink.slice(at, at + 2), 16));
  return (
    Math.max(...parts) - Math.min(...parts) > 60 ||
    Math.abs(brightness(ink) - brightness(paintOf(on).ink)) > 0.45
  );
}
/** Text for a dark sheet, which nobody can read on ours. */
export const isLight = (style: Style): boolean =>
  brightness(readColor(style.get("fontColor")) ?? "#000000") > 0.6;

export const fontOf = (style: Style): FontName => {
  const name = style.get("fontFamily") ?? "";
  if (/mono|courier|consol|menlo|code/i.test(name)) return "mono";
  return /times|georgia|garamond|cambria|(?<!sans[ -]?)serif|computer modern/i.test(
    name,
  )
    ? "serif"
    : "sans";
};

export const lineStyleOf = (style: Style): LineStyle =>
  style.get("dashed") !== "1"
    ? "solid"
    : number(style.get("dashPattern"), 3) <= 1
      ? "dotted"
      : "dashed";

/** Whether it has a shadow, a gradient or the like, which we don't draw. */
export const hasEffect = (style: Style): boolean =>
  ["shadow", "sketch", "glass", "comic", "double"].some(
    (name) => style.get(name) === "1",
  ) ||
  kindName(style) === "doubleEllipse" ||
  (style.get("gradientColor") ?? "none") !== "none" ||
  ["opacity", "fillOpacity", "strokeOpacity"].some(
    (name) => number(style.get(name), 100) < 100,
  );
