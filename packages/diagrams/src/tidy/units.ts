import { boxAround, holdsBox, middle } from "../geometry";
import {
  holdsItems,
  isArrow,
  isPicture,
  isShape,
  onShape,
  type Arrow,
  type Box,
  type Drawing,
  type Item,
  type Shape,
} from "../model";
import { boundsOf, drawnArrow, shapesOf } from "../scene";

/** Which way the arrows of a chart go. */
export type Way = "down" | "right" | "up" | "left";
export const isUpright = (way: Way): boolean => way === "down" || way === "up";
/** The arrows go to where the sheet starts, not to where it ends. */
export const isBackwards = (way: Way): boolean => way === "up" || way === "left";

/** What is placed as one: a shape, a group, or a frame with what is in it. */
export interface Unit {
  key: string;
  /** Every item that goes along. */
  ids: Set<string>;
  /** All the room it takes, with the labels around a picture. */
  box: Box;
  /** What its arrows go to: the shape, without what stands around it. */
  core: Box;
  /** The one shape it is, if it is one. */
  shape: Shape | null;
}

/** The group each of these items is moved with: the outermost one that not all of them are in. */
function groupsOf(items: readonly Item[]): (item: Item) => string | undefined {
  let level = 1;
  const [first] = items;
  for (;;) {
    const group = first?.groups.at(-level);
    if (!group || items.some(({ groups }) => groups.at(-level) !== group)) break;
    level++;
  }
  return ({ groups }) => groups.at(-level);
}

/** Puts shapes together that move as one. */
export function unitsOf(drawing: Drawing, top: readonly Shape[]): Unit[] {
  const shapes = shapesOf(drawing);
  const groupOf = groupsOf(top);
  const units = new Map<string, Unit>();
  for (const { id } of top) {
    const shape = shapes.get(id)!;
    const group = groupOf(shape);
    const key = group ?? id;
    const box = isPicture(shape) ? boundsOf(shape, shapes) : shape;
    const known = units.get(key);
    const unit: Unit = known
      ? {
          ...known,
          box: boxAround([known.box, box])!,
          core: boxAround([known.core, shape])!,
          shape: null,
        }
      : { key, ids: new Set(), box, core: shape, shape };
    unit.ids.add(id);
    for (const item of drawing.items)
      if (
        (group && item.groups.includes(group)) ||
        (holdsItems(shape) && isShape(item) && holdsBox(shape, item))
      )
        unit.ids.add(item.id);
    units.set(key, unit);
  }
  // An arrow that ends on the empty sheet goes along with the shape at its other end.
  for (const item of drawing.items)
    if (isArrow(item) && onShape(item.from) !== onShape(item.to))
      for (const { ids } of units.values())
        if ([item.from, item.to].some((end) => onShape(end) && ids.has(end.shape)))
          ids.add(item.id);
  return [...units.values()];
}

export interface Link {
  arrow: Arrow;
  a: Unit;
  b: Unit;
}
/** The arrows from one unit to another, by their place in the chart: `a` comes first. */
export function linksOf(drawing: Drawing, units: readonly Unit[]): Link[] {
  const unitOf = new Map(
    units.flatMap((unit) => [...unit.ids].map((id) => [id, unit] as const)),
  );
  return drawing.items.filter(isArrow).flatMap((arrow): Link[] => {
    if (!onShape(arrow.from) || !onShape(arrow.to)) return [];
    const [a, b] = [unitOf.get(arrow.from.shape), unitOf.get(arrow.to.shape)];
    if (!a || !b || a === b) return [];
    return [isTurned(arrow) ? { arrow, a: b, b: a } : { arrow, a, b }];
  });
}
/** In UML the arrow goes from the special to the general, and the general stands above. */
export const isTurned = ({ endHead }: Arrow): boolean => endHead === "triangle";

/** How large an arrow's label is; null without one. */
export function labelOf(arrow: Arrow): Box | null {
  if (!arrow.text.length) return null;
  const level = { from: { x: 0, y: 0 }, to: { x: 400, y: 0 }, through: [], tracks: [] };
  return drawnArrow({ ...arrow, ...level }, new Map()).label;
}

/** The way most arrows between these units go now. */
export function wayOf(links: readonly Link[]): Way {
  const count = new Map<Unit, number>();
  for (const { a, b } of links)
    for (const one of [a, b]) count.set(one, (count.get(one) ?? 0) + 1);
  const sum = { x: 0, y: 0 };
  for (const { arrow, a, b } of links) {
    // Tables of a database go side by side: their arrows are at the sides of their rows.
    if (a.shape?.kind === "entity" || b.shape?.kind === "entity") return "right";
    // A family of classes has its general one above, so it says the most. What only hangs on the
    // flow says less about its way than the flow itself.
    const hangs = count.get(a) === 1 || count.get(b) === 1;
    const weight = isTurned(arrow) ? 3 : hangs ? 0.4 : 1;
    const [p, q] = [middle(a.core), middle(b.core)];
    sum.x += Math.max(-1, Math.min(1, (q.x - p.x) / 60)) * weight;
    sum.y += Math.max(-1, Math.min(1, (q.y - p.y) / 60)) * weight;
  }
  if (Math.abs(sum.x) > Math.abs(sum.y)) return sum.x < 0 ? "left" : "right";
  return sum.y < 0 ? "up" : "down";
}
