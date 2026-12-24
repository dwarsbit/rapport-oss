import {
  distanceTo,
  grown,
  holds,
  holdsBox,
  outlineOf,
  pointsOn,
  touches,
} from "../geometry";
import { labelAt } from "../labels";
import {
  isArrow,
  isPicture,
  isShape,
  type Box,
  type Drawing,
  type Item,
  type Point,
  type Shape,
} from "../model";
import { paintOf } from "../paint";
import { boundsOf, drawnArrow, shapesOf } from "../scene";
import { outline, outlineOfShape, textIn } from "../shapes";
import { sizeOf } from "../text";

/** Whether a point is inside an outline. */
function within(points: readonly Point[], { x, y }: Point): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a, b] = [points[i]!, points[j]!];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

const near = (points: readonly Point[], point: Point, most: number, closed: boolean) =>
  points.some((to, i) => {
    const from = points[i - 1] ?? (closed ? points.at(-1)! : null);
    return from !== null && distanceTo(point, from, to) <= most;
  });

const onText = (shape: Shape, point: Point) => {
  const { lines, box } = textIn(shape);
  if (!lines.length) return false;
  const { width } = sizeOf(lines);
  const free = box.width - width;
  const align = shape.kind === "brace" ? "right" : shape.align;
  const x = box.x + (align === "left" ? 0 : align === "right" ? free : free / 2);
  return holds(grown({ ...box, x, width }, 2), point);
};

const seeThrough = ({ kind, color }: Shape) =>
  kind !== "picture" &&
  (kind === "brace" ||
    (kind === "frame" && color === "white") ||
    paintOf(color).fill === null);

/** `on` is on the item itself; `in` is inside a shape you can see through. */
function touch(
  item: Item,
  point: Point,
  most: number,
  shapes: ReadonlyMap<string, Shape>,
) {
  if (isArrow(item)) {
    const { pieces, label } = drawnArrow(item, shapes);
    if (item.text.length && holds(label, point)) return "on";
    return near(pointsOn(pieces), point, most, false) ? "on" : null;
  }
  // The caption and the labels are outside its box.
  if (isPicture(item) && (onText(item, point) || labelAt(item, point, most)))
    return "on";
  if (!holds(grown(item, most), point)) return null;
  if (item.kind === "text") return "on";
  const { edge, open } = outlineOfShape(item);
  const points = outlineOf(edge);
  if (near(points, point, most, !open) || onText(item, point)) return "on";
  if (item.kind === "brace") return "in";
  if (!within(points, point)) return null;
  // A frame is a place to draw in: its inside is the sheet.
  if (item.kind === "frame") return null;
  return seeThrough(item) ? "in" : "on";
}

/** The item under a point: the front one, but not one you see through to another. */
export function itemAt(drawing: Drawing, point: Point, most: number): Item | null {
  const shapes = shapesOf(drawing);
  let behind: Item | null = null;
  for (const item of [...drawing.items].reverse()) {
    const how = touch(item, point, most, shapes);
    if (how === "on") return item;
    if (how === "in") behind ??= item;
  }
  return behind;
}

/** The shape an arrow would end on, also inside a frame when nothing else is there. */
export function shapeAt(drawing: Drawing, point: Point, most: number): Shape | null {
  const all = drawing.items.filter(isShape).reverse();
  const holding = all.filter((shape) => {
    if (!holds(grown(shape, most), point)) return false;
    if (shape.kind === "text" || shape.kind === "brace") return true;
    const points = outlineOf(outlineOfShape(shape).edge);
    return within(points, point) || near(points, point, most, true);
  });
  return (
    holding.find(({ kind }) => kind !== "frame") ??
    // The smallest frame around the point, and only near its edge: its inside is empty sheet.
    holding.find((frame) =>
      near(outlineOf(outline("frame", frame).edge), point, most * 2, true),
    ) ??
    null
  );
}

/** What a box drawn on the sheet selects: shapes it touches, and frames and arrows inside it. */
export function itemsIn(drawing: Drawing, box: Box): string[] {
  const shapes = shapesOf(drawing);
  return drawing.items
    .filter((item) =>
      isShape(item) && item.kind !== "frame"
        ? touches(box, item)
        : holdsBox(box, isShape(item) ? item : boundsOf(item, shapes)),
    )
    .map(({ id }) => id);
}
