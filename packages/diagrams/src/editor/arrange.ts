import { boxAround, holdsBox, isLevel, middle, OUT, touches } from "../geometry";
import { growsBy, linesOf, type Axis, type Changed } from "../grid";
import {
  hasGrid,
  holdsItems,
  isArrow,
  isPicture,
  isShape,
  newArrow,
  newId,
  newShape,
  onShape,
  SIZES,
  turns,
  whole,
  type Arrow,
  type Box,
  type Drawing,
  type End,
  type Gridded,
  type Item,
  type OnShape,
  type PictureShape,
  type Point,
  type Shape,
  type ShapeKind,
  type Side,
  type Turn,
} from "../model";
import { onLine, routed } from "../route";
import { boundsOf, shapesOf } from "../scene";
import { fitted, leastSize, LIFE, turnedAt, turnedSide } from "../shapes";

/** What the editor does to a drawing. Each one gives a new drawing and leaves the old one be. */

export type Ids = ReadonlySet<string>;

export const only = (drawing: Drawing, ids: Ids): Item[] =>
  drawing.items.filter(({ id }) => ids.has(id));

/** Changes the items with these ids. */
export function changed(
  drawing: Drawing,
  ids: Ids,
  change: (item: Item) => Item,
): Drawing {
  let same = true;
  const items = drawing.items.map((item) => {
    const next = ids.has(item.id) ? change(item) : item;
    if (next !== item) same = false;
    return next;
  });
  return same ? drawing : { items };
}

/** The box around some items. */
export function boxOfItems(drawing: Drawing, ids: Ids): Box | null {
  const shapes = shapesOf(drawing);
  return boxAround(
    only(drawing, ids).map((item) => (isShape(item) ? item : boundsOf(item, shapes))),
  );
}

/* ---------- Groups ---------- */

/**
 * What a click on an item selects: its outermost group, or what lies one level inside `inside`,
 * the group someone opened with a double-click.
 */
export function unitOf(
  drawing: Drawing,
  id: string,
  inside: string | null,
): { ids: string[]; group: string | null } {
  const item = drawing.items.find((one) => one.id === id);
  if (!item) return { ids: [], group: null };
  const at = inside ? item.groups.indexOf(inside) : -1;
  const group = (at < 0 ? item.groups.at(-1) : item.groups[at - 1]) ?? null;
  if (!group) return { ids: [id], group };
  const ids = drawing.items
    .filter(({ groups }) => groups.includes(group))
    .map((one) => one.id);
  return { ids, group };
}

/** Whether these items are all of one group and nothing else. */
export const isGroup = (drawing: Drawing, ids: Ids): boolean => {
  const items = only(drawing, ids);
  const group = items[0]?.groups.at(-1);
  return (
    group !== undefined &&
    items.every(({ groups }) => groups.at(-1) === group) &&
    drawing.items.every(({ id, groups }) => ids.has(id) || !groups.includes(group))
  );
};

export const grouped = (drawing: Drawing, ids: Ids): Drawing => {
  const group = newId();
  return changed(drawing, ids, (item) => ({
    ...item,
    groups: [...item.groups, group],
  }));
};
export const ungrouped = (drawing: Drawing, ids: Ids): Drawing =>
  changed(drawing, ids, (item) =>
    item.groups.length ? { ...item, groups: item.groups.slice(0, -1) } : item,
  );

/* ---------- Moving ---------- */

/** With what lies inside the frames and packages that move: it moves along. */
export function withInside(drawing: Drawing, ids: Ids): Ids {
  const frames = only(drawing, ids).filter(isShape).filter(holdsItems);
  if (!frames.length) return ids;
  const all = new Set(ids);
  for (const item of drawing.items)
    if (
      isShape(item) &&
      frames.some((frame) => frame !== item && holdsBox(frame, item))
    )
      all.add(item.id);
  return all;
}

const shifted = ({ x, y }: Point, by: Point): Point => ({ x: x + by.x, y: y + by.y });

/**
 * Moves items. An arrow's ends on the sheet move when it is one of them, and the places it
 * passes through when both its ends move.
 */
export function moved(drawing: Drawing, ids: Ids, by: Point): Drawing {
  if (!by.x && !by.y) return drawing;
  return {
    items: drawing.items.map((item) => {
      if (isShape(item))
        return ids.has(item.id) ? { ...item, ...shifted(item, by) } : item;
      const goes = (end: End) => (onShape(end) ? ids.has(end.shape) : ids.has(item.id));
      const end = (one: End): End =>
        onShape(one) || !goes(one) ? one : { ...one, ...shifted(one, by) };
      const both = goes(item.from) && goes(item.to);
      if (!both && !(goes(item.from) || goes(item.to))) return item;
      return {
        ...item,
        from: end(item.from),
        to: end(item.to),
        ...(both ? movedLine(item, drawing, by) : {}),
      };
    }),
  };
}

function movedLine(arrow: Arrow, drawing: Drawing, by: Point): Partial<Arrow> {
  if (!arrow.tracks.length)
    return { through: arrow.through.map((point) => shifted(point, by)) };
  const [side] = routed(arrow, shapesOf(drawing)).sides;
  const level = side === "left" || side === "right";
  return {
    tracks: arrow.tracks.map(
      (track, i) => track + ((i % 2 === 0) === level ? by.x : by.y),
    ),
  };
}

/** The shortest side a picture can get by dragging. */
const LEAST_PICTURE = 16;
/** Whether an arrow goes from the line of one lifeline to that of another, or back to itself. */
export const isMessage = (
  { from, to }: Arrow,
  shapes: ReadonlyMap<string, Shape>,
): boolean =>
  [from, to].every((end) => onShape(end) && onLine(end, shapes.get(end.shape) ?? null));

/** A message this much lower on its lifelines, as far as both of them go. */
export function later(drawing: Drawing, arrow: Arrow, by: number): Arrow {
  const shapes = shapesOf(drawing);
  const heightOf = (end: End) => (onShape(end) && shapes.get(end.shape)?.height) || 1;
  const placeOf = (end: End) => heightOf(end) * ((onShape(end) && end.at) || 0.5);
  const ends = [arrow.from, arrow.to];
  const least = Math.max(...ends.map((end) => LIFE - placeOf(end)));
  const most = Math.min(...ends.map((end) => heightOf(end) - placeOf(end)));
  const down = Math.min(most, Math.max(least, by));
  const moved = (end: End): End => ({
    ...end,
    at: (placeOf(end) + down) / heightOf(end),
  });
  return { ...arrow, from: moved(arrow.from), to: moved(arrow.to) };
}

/** Messages stay at their height when their lifeline gets another length. */
export function keptLevels(before: Drawing, after: Drawing): Drawing {
  const old = shapesOf(before);
  const longer = new Map(
    after.items.filter(isShape).flatMap((shape) => {
      const was = old.get(shape.id);
      return shape.kind === "lifeline" && was && was.height !== shape.height
        ? [[shape.id, { was, now: shape }]]
        : [];
    }),
  );
  if (!longer.size) return after;
  const end = (one: End): End => {
    const change = onShape(one) && longer.get(one.shape);
    if (!change || one.at === undefined || !one.side || !isLevel(one.side)) return one;
    const { was, now } = change;
    const y = was.y + was.height * one.at;
    return { ...one, at: Math.min(1, Math.max(0, (y - now.y) / now.height)) };
  };
  return {
    items: after.items.map((item) =>
      isArrow(item) ? { ...item, from: end(item.from), to: end(item.to) } : item,
    ),
  };
}

/**
 * Puts a shape with other rows or columns in the drawing. Arrows stay on their row, and what is
 * drawn in a lane goes where the lane goes.
 */
export function regridded(
  drawing: Drawing,
  before: Gridded,
  { shape: after, now }: Changed,
  axis: Axis,
): Drawing {
  if (after === before) return drawing;
  const end = (one: End): End => {
    if (!onShape(one) || one.shape !== before.id || one.row === undefined) return one;
    const row = axis === "row" ? now(one.row) : one.row;
    if (row !== null) return row === one.row ? one : { ...one, row };
    const { row: _, ...rest } = one;
    return rest;
  };
  let next: Drawing = {
    items: drawing.items.map((item) =>
      item.id === before.id
        ? after
        : isArrow(item)
          ? { ...item, from: end(item.from), to: end(item.to) }
          : item,
    ),
  };
  if (before.kind !== "lanes" || axis !== growsBy(before)) return next;
  const places = (shape: Gridded) => linesOf(shape)[axis === "row" ? "down" : "across"];
  const [old, fresh] = [places(before), places(after)];
  const inside = withInside(drawing, new Set([before.id]));
  for (let lane = 0; lane + 1 < old.length; lane++) {
    const ids = new Set(
      drawing.items
        .filter((item) => isShape(item) && item.id !== before.id && inside.has(item.id))
        .filter((item) => {
          const at = middle(item as Shape)[axis === "row" ? "y" : "x"];
          return at >= old[lane]! && at < old[lane + 1]!;
        })
        .map(({ id }) => id),
    );
    if (!ids.size) continue;
    const to = now(lane);
    // A lane goes with everything in it.
    if (to === null) next = removed(next, ids);
    else {
      const by = fresh[to]! - old[lane]!;
      next = moved(next, ids, axis === "row" ? { x: 0, y: by } : { x: by, y: 0 });
    }
  }
  return next;
}

/** Turns shapes a quarter, each around its own middle, with the ends of arrows on their sides. */
export function turnedShapes(drawing: Drawing, ids: Ids, by: 90 | 270): Drawing {
  const turning = new Set<string>();
  const next = changed(drawing, ids, (item) => {
    if (isArrow(item) || !mayTurn(item)) return item;
    turning.add(item.id);
    const { x, y } = middle(item);
    const [width, height] = [item.height, item.width];
    const { turn = 0, ...rest } = item;
    const now = (turn + by) % 360;
    return fitted({
      ...rest,
      ...(now && turns(item) ? { turn: now as Turn } : {}),
      x: x - width / 2,
      y: y - height / 2,
      width,
      height,
    });
  });
  const end = (one: End): End => {
    if (!onShape(one) || !one.side || !turning.has(one.shape)) return one;
    const { side, at } = one;
    return {
      ...one,
      side: turnedSide(side, by),
      ...(at === undefined ? {} : { at: turnedAt(side, at, by) }),
    };
  };
  if (next === drawing) return drawing;
  return {
    items: next.items.map((item) =>
      isArrow(item)
        ? { ...item, from: end(item.from), to: end(item.to), tracks: [] }
        : item,
    ),
  };
}
/** A bar has nothing to turn but its box. */
export const mayTurn = (item: Item): boolean => turns(item) || item.kind === "bar";

/** Moves and stretches items from one box to another. */
export function resized(drawing: Drawing, ids: Ids, from: Box, to: Box): Drawing {
  const [sx, sy] = [
    from.width ? to.width / from.width : 1,
    from.height ? to.height / from.height : 1,
  ];
  const place = ({ x, y }: Point): Point => ({
    x: to.x + (x - from.x) * sx,
    y: to.y + (y - from.y) * sy,
  });
  return changed(drawing, ids, (item) => {
    if (isPicture(item)) return grownPicture(item, ids.size === 1);
    if (isArrow(item)) {
      const end = (one: End): End => (onShape(one) ? one : { ...one, ...place(one) });
      return {
        ...item,
        from: end(item.from),
        to: end(item.to),
        through: item.through.map(place),
        tracks: [],
      };
    }
    const least = leastSize(item);
    const next: Shape = {
      ...item,
      ...place(item),
      width: Math.max(least.width, item.width * sx),
      height: Math.max(least.height, item.height * sy),
    };
    const along = item.turn === 90 || item.turn === 270 ? "height" : "width";
    if (item.kind === "text" && next[along] !== item[along]) next.wraps = true;
    return fitted(next);
  });

  /** A picture is never stretched. Alone it follows the side that is dragged. */
  function grownPicture(item: PictureShape, alone: boolean): Shape {
    const by = alone && (sx === 1 || sy === 1) ? sx * sy : Math.min(sx, sy);
    const { width, height } = item;
    const scale = Math.max(by, LEAST_PICTURE / Math.min(width, height));
    if (alone)
      return { ...item, ...place(item), width: width * scale, height: height * scale };
    const center = place({ x: item.x + width / 2, y: item.y + height / 2 });
    return {
      ...item,
      x: center.x - (width * scale) / 2,
      y: center.y - (height * scale) / 2,
      width: width * scale,
      height: height * scale,
    };
  }
}

/* ---------- Arranging ---------- */

export type Alignment = "left" | "center" | "right" | "top" | "middle" | "bottom";

/** The things that are arranged: a group counts as one. */
function units(drawing: Drawing, ids: Ids): { ids: Set<string>; box: Box }[] {
  const all = new Map<string, Set<string>>();
  for (const item of only(drawing, ids)) {
    // An arrow goes where its shapes go.
    if (isArrow(item)) continue;
    const key = item.groups.at(-1) ?? item.id;
    all.set(key, (all.get(key) ?? new Set()).add(item.id));
  }
  return [...all.values()].map((own) => ({ ids: own, box: boxOfItems(drawing, own)! }));
}

export function aligned(drawing: Drawing, ids: Ids, to: Alignment): Drawing {
  const parts = units(drawing, ids);
  const all = boxAround(parts.map(({ box }) => box));
  if (!all) return drawing;
  let next = drawing;
  for (const { ids: own, box } of parts) {
    const free = { x: all.width - box.width, y: all.height - box.height };
    const by = { x: all.x - box.x, y: all.y - box.y };
    next = moved(next, own, {
      x:
        to === "left"
          ? by.x
          : to === "center"
            ? by.x + free.x / 2
            : to === "right"
              ? by.x + free.x
              : 0,
      y:
        to === "top"
          ? by.y
          : to === "middle"
            ? by.y + free.y / 2
            : to === "bottom"
              ? by.y + free.y
              : 0,
    });
  }
  return next;
}

/** Makes the room between shapes the same, with the outer two where they are. */
export function spread(drawing: Drawing, ids: Ids, axis: "x" | "y"): Drawing {
  const size = axis === "x" ? "width" : "height";
  const parts = units(drawing, ids).sort((a, b) => a.box[axis] - b.box[axis]);
  if (parts.length < 3) return drawing;
  const [first, last] = [parts[0]!.box, parts.at(-1)!.box];
  const inner = parts.slice(1, -1);
  const room =
    last[axis] -
    (first[axis] + first[size]) -
    inner.reduce((sum, { box }) => sum + box[size], 0);
  const gap = room / (parts.length - 1);
  let next = drawing;
  let at = first[axis] + first[size] + gap;
  for (const { ids: own, box } of inner) {
    const by = at - box[axis];
    next = moved(next, own, axis === "x" ? { x: by, y: 0 } : { x: 0, y: by });
    at += box[size] + gap;
  }
  return next;
}

export type Order = "front" | "back" | "forward" | "backward";

export function ordered(drawing: Drawing, ids: Ids, order: Order): Drawing {
  const items = [...drawing.items];
  const mine = items.filter(({ id }) => ids.has(id));
  const rest = items.filter(({ id }) => !ids.has(id));
  if (order === "front") return { items: [...rest, ...mine] };
  if (order === "back") return { items: [...mine, ...rest] };
  // One step past the nearest item that overlaps would be hard to follow: one place is.
  const step = order === "forward" ? 1 : -1;
  const from = order === "forward" ? items.length - 2 : 1;
  for (let i = from; i >= 0 && i < items.length; i -= step) {
    const other = items[i + step]!;
    if (ids.has(items[i]!.id) && !ids.has(other.id))
      [items[i], items[i + step]] = [other, items[i]!];
  }
  return { items };
}

/* ---------- Adding and removing ---------- */

/** Without these items, and without arrows to a shape that is gone. */
export const removed = (drawing: Drawing, ids: Ids): Drawing =>
  whole({ items: drawing.items.filter(({ id }) => !ids.has(id)) });

/** A frame or a package starts at the back: what it is drawn around stays in reach. */
export const added = (drawing: Drawing, ...items: Item[]): Drawing => ({
  items: [
    ...items.filter(holdsItems),
    ...drawing.items,
    ...items.filter((item) => !holdsItems(item)),
  ],
});

/** Copies with ids of their own. An arrow to a shape that isn't copied ends where it was. */
export function copied(items: readonly Item[], shapes = shapesOf({ items })): Item[] {
  const ids = new Map<string, string>();
  const own = (id: string) => {
    if (!ids.has(id)) ids.set(id, newId());
    return ids.get(id)!;
  };
  const inside = new Set(items.filter(isShape).map(({ id }) => id));
  return items.map((item) => {
    const common = { id: own(item.id), groups: item.groups.map(own) };
    if (isShape(item)) return { ...item, ...common };
    const { pieces } = routed(item, shapes);
    const end = (one: End, place: Point): End =>
      !onShape(one)
        ? one
        : inside.has(one.shape)
          ? { ...one, shape: own(one.shape) }
          : place;
    return {
      ...item,
      ...common,
      from: end(item.from, pieces[0]!.from),
      to: end(item.to, pieces.at(-1)!.to),
    };
  });
}

/** The room between a shape and one that is added beside it. */
const APART = 60;

/** Shapes that are rarely followed by another of their kind: after them comes an ordinary one. */
const ONCE: ReadonlySet<ShapeKind> = new Set([
  "text",
  "frame",
  "picture",
  "table",
  "lanes",
  "brace",
  "start",
  "end",
  "bar",
]);
/** The size of a shape that is added to one. */
export const sizeAfter = (shape: Shape): readonly [number, number] =>
  ONCE.has(shape.kind)
    ? SIZES.rounded
    : hasGrid(shape)
      ? SIZES[shape.kind]
      : [shape.width, shape.height];

/** The box of a new shape beside another, moved over when something is there already. */
export function besideBox(drawing: Drawing, shape: Shape, side: Side): Box {
  const [width, height] = sizeAfter(shape);
  const out = OUT[side];
  const start: Box = {
    x:
      shape.x +
      shape.width / 2 -
      width / 2 +
      out.x * ((shape.width + width) / 2 + APART),
    y:
      shape.y +
      shape.height / 2 -
      height / 2 +
      out.y * ((shape.height + height) / 2 + APART),
    width,
    height,
  };
  // What the shape is in may hold the new one too.
  const others = drawing.items
    .filter(isShape)
    .filter((one) => !holdsItems(one) || (holdsItems(shape) && !holdsBox(one, shape)));
  for (let i = 0; i < 12; i++) {
    // First to one side, then to the other.
    const by = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
    const box = out.x
      ? { ...start, y: start.y + by * (height + 30) }
      : { ...start, x: start.x + by * (width + 30) };
    if (!others.some((one) => touches(one, box))) return box;
  }
  return start;
}

/** A shape like another, for the end of an arrow from it. */
export const shapeLike = (shape: Shape, box: Box): Shape =>
  ONCE.has(shape.kind)
    ? newShape("rounded", box, { font: shape.font })
    : newShape(shape.kind, box, {
        color: shape.color,
        lineWidth: shape.lineWidth,
        lineStyle: shape.lineStyle,
        font: shape.font,
        size: shape.size,
        align: shape.align,
        ...(shape.turn ? { turn: shape.turn } : {}),
      });

/** The side an arrow leaves by is only kept where it wouldn't choose it itself. */
export function loosened(arrow: Arrow, shapes: ReadonlyMap<string, Shape>): Arrow {
  const free = (end: End): End => {
    if (!onShape(end) || !end.side || end.at !== undefined) return end;
    const { side: _, ...rest } = end;
    return rest;
  };
  const loose = { ...arrow, from: free(arrow.from), to: free(arrow.to) };
  const [one, two] = [routed(arrow, shapes).sides, routed(loose, shapes).sides];
  return one[0] === two[0] && one[1] === two[1] ? loose : arrow;
}

/** An arrow from a shape's side to a new shape beside it. */
export function extended(
  drawing: Drawing,
  shape: Shape,
  side: Side,
  style: Partial<Arrow> = {},
): { drawing: Drawing; shape: Shape } {
  const next = shapeLike(shape, besideBox(drawing, shape, side));
  // From one lifeline to another goes a message, a little under their boxes.
  const message = shape.kind === "lifeline" && isLevel(side);
  const at = message ? { at: Math.min(1, 80 / shape.height) } : {};
  const from: OnShape = { shape: shape.id, side, ...at };
  const to: OnShape = {
    shape: next.id,
    ...(message ? { side: side === "left" ? "right" : "left", ...at } : {}),
  };
  const arrow = newArrow(from, to, { font: shape.font, ...style });
  const shapes = new Map([
    [shape.id, shape],
    [next.id, next],
  ]);
  return { drawing: added(drawing, loosened(arrow, shapes), next), shape: next };
}
