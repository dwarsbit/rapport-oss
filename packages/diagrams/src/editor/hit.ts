import {
  distanceTo,
  grown,
  holds,
  holdsBox,
  outlineOf,
  pointsOn,
  touches,
} from "../geometry";
import { cellAt, holdsText, linesOf } from "../grid";
import { labelAt } from "../labels";
import {
  hasGrid,
  holdsItems,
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
import { boundsOf, drawnArrow, shapesOf, showsSheet } from "../scene";
import { LIFE, outline, wordsBox } from "../shapes";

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
  const box = wordsBox(shape);
  return box !== null && holds(grown(box, 2), point);
};
/** Whether a point is on the line under a lifeline's box. */
const onLifeline = ({ kind, x, y, width, height }: Shape, point: Point, most: number) =>
  kind === "lifeline" &&
  distanceTo(
    point,
    { x: x + width / 2, y: y + LIFE },
    { x: x + width / 2, y: y + height },
  ) <= most;

const seeThrough = (shape: Shape) =>
  shape.kind !== "picture" &&
  (shape.kind === "brace" || showsSheet(shape) || paintOf(shape.color).fill === null);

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
  // These have words beside or under them.
  const outside = item.kind === "brace" || item.kind === "actor" || isPicture(item);
  if (outside && onText(item, point)) return "on";
  if (isPicture(item) && labelAt(item, point, most)) return "on";
  if (!holds(grown(item, most), point)) return null;
  // A figure this thin is hard to hit between its lines.
  if (item.kind === "text" || item.kind === "actor") return "on";
  if (onLifeline(item, point, most)) return "on";
  const { edge, open } = outline(item);
  const points = outlineOf(edge);
  if (near(points, point, most, !open) || onText(item, point)) return "on";
  if (item.kind === "brace") return "in";
  if (!within(points, point)) return null;
  if (hasGrid(item) && item.kind === "lanes") {
    const cell = cellAt(item, point);
    if (cell && holdsText(item, cell)) return "on";
    const { across, down } = linesOf(item);
    const by = (places: readonly number[], at: number) =>
      places.some((place) => Math.abs(place - at) <= most);
    if (by(across, point.x) || by(down, point.y)) return "on";
  }
  // A frame is a place to draw in: its inside is the sheet.
  if (holdsItems(item)) return null;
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
    if (shape.kind === "text" || shape.kind === "brace" || shape.kind === "actor")
      return true;
    if (onLifeline(shape, point, most)) return true;
    const points = outlineOf(outline(shape).edge);
    return within(points, point) || near(points, point, most, true);
  });
  return (
    holding.find((shape) => !holdsItems(shape)) ??
    // The smallest frame around the point, and only near its edge: its inside is empty sheet.
    holding.find((frame) =>
      near(outlineOf(outline(frame).edge), point, most * 2, true),
    ) ??
    null
  );
}

/** What a box drawn on the sheet selects: shapes it touches, and frames and arrows inside it. */
export function itemsIn(drawing: Drawing, box: Box): string[] {
  const shapes = shapesOf(drawing);
  return drawing.items
    .filter((item) =>
      isShape(item) && !holdsItems(item)
        ? touches(box, item)
        : holdsBox(box, isShape(item) ? item : boundsOf(item, shapes)),
    )
    .map(({ id }) => id);
}
