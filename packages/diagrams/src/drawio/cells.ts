import type { Box, Point } from "../model";

/** What a page is made of: a flat list of cells that name the cell they are in. */

/** `ellipse;rounded=1;fillColor=#fff`: the first name without a value is a kind of shape. */
export type Style = ReadonlyMap<string, string>;
export const KIND = "";

export interface Geometry extends Box {
  /** On a line: `x` runs from -1 (its start) to 1. In a shape: parts of its size. */
  relative: boolean;
  offset: Point;
  /** Where a line without a shape at its end starts and stops. */
  start: Point | null;
  stop: Point | null;
  /** The points a line is led through. */
  points: Point[];
}

export interface Cell {
  id: string;
  parent: string | null;
  is: "shape" | "arrow" | "layer";
  /** Its text, which is HTML when its style says so. */
  value: string;
  style: Style;
  visible: boolean;
  /** Its text shows, but not what is in it. */
  collapsed: boolean;
  source: string | null;
  target: string | null;
  link: boolean;
  geometry: Geometry | null;
}

export function readStyle(text: string): Style {
  const style = new Map<string, string>();
  for (const part of text.split(";")) {
    const at = part.indexOf("=");
    if (at > 0) style.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
    else if (part.trim() && !style.has(KIND)) style.set(KIND, part.trim());
  }
  return style;
}

export function number(value: string | null | undefined, usual = 0): number {
  const read = parseFloat(value ?? "");
  return Number.isFinite(read) && Math.abs(read) < 1_000_000 ? read : usual;
}
const readPoint = (element: Element): Point => ({
  x: number(element.getAttribute("x")),
  y: number(element.getAttribute("y")),
});

function readGeometry(cell: Element): Geometry | null {
  const element = [...cell.children].find(({ nodeName }) => nodeName === "mxGeometry");
  if (!element) return null;
  const named = (name: string) =>
    [...element.children].find((child) => child.getAttribute("as") === name);
  const point = (name: string) => {
    const found = named(name);
    return found ? readPoint(found) : null;
  };
  return {
    ...readPoint(element),
    width: number(element.getAttribute("width")),
    height: number(element.getAttribute("height")),
    relative: element.getAttribute("relative") === "1",
    offset: point("offset") ?? { x: 0, y: 0 },
    start: point("sourcePoint"),
    stop: point("targetPoint"),
    points: [...(named("points")?.children ?? [])].map(readPoint),
  };
}

function readCell(cell: Element): Cell {
  // A cell with a link or data of its own is wrapped in an element that has its id and text.
  const outer = cell.parentElement;
  const wrap = outer && outer.nodeName !== "root" ? outer : null;
  const get = (name: string) => cell.getAttribute(name);
  let value = wrap?.getAttribute("label") ?? get("value") ?? "";
  if (wrap?.getAttribute("placeholders") === "1")
    value = value.replace(
      /%([\w-]+)%/g,
      (all, name: string) => wrap.getAttribute(name) ?? all,
    );
  return {
    id: wrap?.getAttribute("id") ?? get("id") ?? "",
    parent: get("parent"),
    is: get("vertex") === "1" ? "shape" : get("edge") === "1" ? "arrow" : "layer",
    value,
    style: readStyle(get("style") ?? ""),
    visible: get("visible") !== "0",
    collapsed: get("collapsed") === "1",
    source: get("source"),
    target: get("target"),
    link: wrap?.hasAttribute("link") ?? false,
    geometry: readGeometry(cell),
  };
}

export const readCells = (model: Element): Cell[] =>
  [...model.getElementsByTagName("mxCell")].map(readCell);
