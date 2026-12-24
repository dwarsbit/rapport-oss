import { moved, withInside } from "../editor/arrange";
import { boxAround, grown, holdsBox, touches } from "../geometry";
import {
  hasGrid,
  holdsItems,
  isArrow,
  isPicture,
  isShape,
  onShape,
  type Box,
  type Drawing,
  type Item,
  type Shape,
} from "../model";
import { boundsOf, shapesOf } from "../scene";
import { led } from "./arrows";
import { inCharts, type Plan } from "./chart";
import { inLanes } from "./lanes";
import { inSequence } from "./sequence";
import { linksOf, unitsOf, wayOf, type Unit, type Way } from "./units";

export type { Way } from "./units";

export interface Tidied {
  drawing: Drawing;
  /** Which way its arrows go now. Null when nothing goes a way, as in lanes and sequences. */
  way: Way | null;
}

/** The room in a frame around what is in it, and for its name. */
const INSIDE = 28;
const NAME = 20;

type Ids = ReadonlySet<string>;

/** Whether arrows connect two of these shapes, or two of all of them. */
export function mayTidy(drawing: Drawing, chosen: Ids | null = null): boolean {
  const ids = chosenIn(drawing, chosen);
  return drawing.items.some(
    (item) =>
      isArrow(item) &&
      onShape(item.from) &&
      onShape(item.to) &&
      item.from.shape !== item.to.shape &&
      ids.has(item.from.shape) &&
      ids.has(item.to.shape),
  );
}

/**
 * Lays out the shapes that arrows connect, and leads the arrows around what is in their way. With
 * `chosen`, only those. Without `wish`, the arrows go the way most of them go already.
 */
export function tidied(
  drawing: Drawing,
  chosen: Ids | null = null,
  wish: Way | null = null,
): Tidied {
  // What is beside what in a messy drawing says little. Once it is tidy that says more, so we look
  // again until nothing changes: a second click does nothing then either.
  let best = once(drawing, chosen, wish);
  const most = drawing.items.length > MANY ? 2 : 5;
  for (let round = 1; round < most; round++) {
    const next = once(best.drawing, chosen, wish);
    if (next.drawing === best.drawing) break;
    best = next;
  }
  return same(drawing, best.drawing) ? { ...best, drawing } : best;
}

/** More items than this would take too long to look at again and again. */
const MANY = 120;

function once(drawing: Drawing, chosen: Ids | null, wish: Way | null): Tidied {
  const ids = chosenIn(drawing, chosen);
  const plans = new Map<string, Plan>();
  /** The arrows that go another way: not those within a group that moves as one. */
  const arrows = new Set<string>();
  let next = drawing;
  let main: Way | null = null;

  /** Within a frame before the frame itself, which gets as large as what is in it. */
  const layOut = (holder: Shape | null) => {
    const pool = drawing.items.filter(
      (item): item is Shape =>
        isShape(item) &&
        ids.has(item.id) &&
        item !== holder &&
        (!holder || holdsBox(holder, item)),
    );
    const holders = pool.filter(holdsItems);
    const top = pool.filter(
      (one) => !holders.some((other) => other !== one && holdsBox(other, one)),
    );
    top.filter(holdsItems).forEach(layOut);
    const units = unitsOf(next, top);
    const links = linksOf(next, units);
    links.forEach(({ arrow }) => arrows.add(arrow.id));
    if (holder && hasGrid(holder)) {
      next = inLanes(next, holder, units, links);
      return;
    }
    const isLine = ({ shape }: Unit) => shape?.kind === "lifeline";
    if (units.some(isLine)) next = inSequence(next, units);
    const flow = links.filter(({ a, b }) => !isLine(a) && !isLine(b));
    if (flow.length) {
      const natural = wayOf(flow);
      const way = wish ?? natural;
      const inside = new Set(units.flatMap((unit) => [...unit.ids]));
      const others = holder
        ? []
        : next.items
            .filter(isShape)
            .filter((shape) => !inside.has(shape.id) && !holdsItems(shape));
      const laid = inCharts(next, units, flow, natural, way, others);
      next = laid.drawing;
      laid.plans.forEach((plan, id) => plans.set(id, plan));
      // The whole sheet says more than a frame on it.
      if (!holder || !main) main = way;
    } else next = apart(drawing, next, units);
    if (holder) next = around(next, holder.id, top, links.length > 0);
  };
  layOut(null);
  next = holding(drawing, next, ids);
  for (const item of drawing.items) {
    if (!isArrow(item) || !onShape(item.from) || !onShape(item.to)) continue;
    // One to a shape that stays where it is.
    if (ids.has(item.from.shape) !== ids.has(item.to.shape)) arrows.add(item.id);
  }
  next = led(next, arrows, plans);
  return { drawing: same(drawing, next) ? drawing : next, way: main };
}

/** The shapes to lay out: the chosen ones with what is in them, or all. In lanes, all of those. */
function chosenIn(drawing: Drawing, chosen: Ids | null): Ids {
  const shapes = drawing.items.filter(isShape);
  if (!chosen) return new Set(shapes.map(({ id }) => id));
  const own = shapes.filter(({ id }) => chosen.has(id));
  const lanes = shapes.filter(
    (shape) => shape.kind === "lanes" && own.some((one) => holdsBox(shape, one)),
  );
  return withInside(drawing, new Set([...own, ...lanes].map(({ id }) => id)));
}

const roomOf = (shapes: ReadonlyMap<string, Shape>, id: string): Box => {
  const shape = shapes.get(id)!;
  return isPicture(shape) ? boundsOf(shape, shapes) : shape;
};
const placed = (drawing: Drawing, id: string, box: Box): Drawing => ({
  items: drawing.items.map((item) =>
    item.id === id ? ({ ...item, ...box } as Shape) : item,
  ),
});

/** A frame around what is in it: as tight as it can be, or only as much larger as it has to be. */
function around(
  drawing: Drawing,
  id: string,
  inside: readonly { id: string }[],
  tight: boolean,
): Drawing {
  const shapes = shapesOf(drawing);
  const holder = shapes.get(id)!;
  const box = boxAround(inside.map((one) => roomOf(shapes, one.id)));
  if (!box) return drawing;
  const name = holder.text.length ? NAME : 0;
  const { x, y, width, height } = grown(box, INSIDE);
  const room = { x, y: y - name, width, height: height + name };
  if (tight) return placed(drawing, id, room);
  return holdsBox(holder, box)
    ? drawing
    : placed(drawing, id, boxAround([holder, room])!);
}

/** The frames that weren't chosen still hold what was in them. */
function holding(before: Drawing, after: Drawing, ids: Ids): Drawing {
  const shapes = before.items.filter(isShape);
  const holders = shapes.filter((shape) => holdsItems(shape) && !ids.has(shape.id));
  // The smallest first: another one can be around it.
  holders.sort((a, b) => a.width * a.height - b.width * b.height);
  return holders.reduce((next, holder) => {
    const inside = shapes.filter((one) => one !== holder && holdsBox(holder, one));
    if (!inside.some(({ id }) => ids.has(id)) || hasGrid(holder)) return next;
    return around(next, holder.id, inside, false);
  }, after);
}

/** What a frame that got larger would lie on goes out of its way, as far from it as it was. */
function apart(before: Drawing, after: Drawing, units: readonly Unit[]): Drawing {
  const shapes = shapesOf(before);
  const done: { box: Box; old: Box }[] = [];
  let next = after;
  for (const { ids, box } of [...units].sort(
    (a, b) => a.box.y - b.box.y || a.box.x - b.box.x,
  )) {
    const own = [...ids].filter((id) => shapes.has(id));
    const old = boxAround(own.map((id) => roomOf(shapes, id)))!;
    let here = box;
    for (let tries = 0; tries < 50; tries++) {
      const hit = done.find((one) => touches(one.box, here) && !touches(one.old, old));
      if (!hit) break;
      const right = hit.old.x + hit.old.width;
      const bottom = hit.old.y + hit.old.height;
      here =
        old.x >= right
          ? { ...here, x: hit.box.x + hit.box.width + old.x - right }
          : { ...here, y: hit.box.y + hit.box.height + Math.max(8, old.y - bottom) };
    }
    done.push({ box: here, old });
    next = moved(next, ids, { x: here.x - box.x, y: here.y - box.y });
  }
  return next;
}

/** Whether nothing changed that anyone could see. */
const same = (before: Drawing, after: Drawing): boolean =>
  before === after ||
  before.items.every((item, i) => {
    const other = after.items[i]!;
    return item === other || written(item) === written(other);
  });
const written = (item: Item) =>
  JSON.stringify(item, (_, value: unknown) =>
    typeof value === "number" ? Math.round(value * 100) / 100 : value,
  );
