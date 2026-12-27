import { boxOfItems, moved, removed } from "../editor/arrange";
import { boxAround, grown, holdsBox, middle } from "../geometry";
import { goesAcross, linesOf, resizedGrid } from "../grid";
import {
  hasGrid,
  holdsItems,
  isArrow,
  isPicture,
  isShape,
  onShape,
  type Box,
  type Drawing,
  type Gridded,
  type Item,
  type Shape,
} from "../model";
import { fitted } from "../shapes";
import { mayTidy, tidied, type Way } from "../tidy";
import { checked, type Check } from "./check";
import {
  arrowOf,
  COLUMN,
  LOOKS,
  ROW,
  shapeOf,
  wordsOf,
  type DraftArrow,
  type DraftShape,
  type Drafted,
  type Role,
} from "./draft";
import {
  DraftProblem,
  isFields,
  listOf,
  readArrows,
  readShapes,
  roleOf,
  words,
} from "./read";
import { lanesOf, partOf, wordsOn, type SheetNames } from "./sheet";

/** Something on the sheet that gets another text, look or place. */
interface Setting {
  id: string;
  text?: string;
  is?: Role;
  in?: string;
  from?: string;
}
/** What a model wants different on a sheet. */
export interface Change {
  add: DraftShape[];
  arrows: DraftArrow[];
  set: Setting[];
  remove: string[];
  /** Leaves everything where it is, for a drawing whose places have a meaning. */
  keep: boolean;
  way: "down" | "right" | null;
}

/** Reads what a model wrote as a change to this sheet, or throws a `DraftProblem`. */
export function readChange(
  value: unknown,
  drawing: Drawing,
  names: SheetNames,
): Change {
  if (!isFields(value)) throw new DraftProblem("The change must be an object.");
  const here = (id: string) => {
    const item = names.find(drawing, id);
    return item && isShape(item);
  };
  const add = readShapes(value.add, "add");
  const taken = add.find(({ id }) => here(id));
  if (taken) throw new DraftProblem(`The sheet has a shape "${taken.id}" already.`);
  const fresh = new Set(add.map(({ id }) => id));
  const arrows = readArrows(
    value.arrows,
    "arrows",
    (id) => fresh.has(id) || !!here(id),
  );
  if (arrows.some(({ to }) => to.includes(">")))
    throw new DraftProblem("An arrow to an arrow needs draw_diagram with a model.");
  const set = listOf(value.set, "set").map((fields): Setting => {
    const id = words(fields.id);
    if (!names.find(drawing, id)) throw new DraftProblem(`There is no "${id}".`);
    const [text, part, from] = [
      words(fields.text),
      words(fields.in),
      words(fields.from),
    ];
    return {
      id,
      ...(text ? { text } : {}),
      ...(fields.is ? { is: roleOf(fields.is) } : {}),
      ...(part ? { in: part } : {}),
      ...(from ? { from } : {}),
    };
  });
  const remove = Array.isArray(value.remove) ? value.remove.map((id) => words(id)) : [];
  for (const id of remove)
    if (!names.find(drawing, id)) throw new DraftProblem(`There is no "${id}".`);
  if (!add.length && !arrows.length && !set.length && !remove.length)
    throw new DraftProblem("The change has nothing in it.");
  const way = value.way === "right" || value.way === "down" ? value.way : null;
  return { add, arrows, set, remove, keep: value.layout === "keep", way };
}

const replaced = (drawing: Drawing, next: Item): Drawing => ({
  items: drawing.items.map((item) => (item.id === next.id ? next : item)),
});
const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** The frame, or the lanes and which of them, with a name. */
function placeNamed(drawing: Drawing, name: string) {
  for (const item of drawing.items) {
    if (!isShape(item) || !holdsItems(item)) continue;
    if (hasGrid(item)) {
      const lane = lanesOf(item).findIndex((one) => same(one, name));
      if (lane >= 0) return { holder: item, lane };
    } else if (same(item.text.map(({ text }) => text).join(""), name))
      return { holder: item, lane: null };
  }
  return undefined;
}
type Place = NonNullable<ReturnType<typeof placeNamed>>;

/** Lanes with one more lane at the end. */
function withLane(drawing: Drawing, lanes: Gridded, name: string): Drawing {
  const { grid } = lanes;
  const cell = [{ text: name, bold: true }];
  const size = 110;
  const next = goesAcross(lanes)
    ? resizedGrid(lanes, {
        rows: [...grid.rows, size],
        cells: [...grid.cells, grid.columns.map((_, i) => (i ? [] : cell))],
      })
    : resizedGrid(lanes, {
        columns: [...grid.columns, size * 2],
        cells: grid.cells.map((row, i) => [...row, i ? [] : cell]),
        aligns: [...grid.aligns, "center"],
      });
  return replaced(drawing, next);
}

/** Moves what lies past the right or the bottom of a frame that grows, so it takes nothing in. */
function grownTo(drawing: Drawing, frame: Shape, own: Shape): Drawing {
  const goal = boxAround([frame, grown(own, 20)])!;
  const [right, bottom] = [frame.x + frame.width, frame.y + frame.height];
  const inside = (one: Shape) =>
    one === frame || one.id === own.id || holdsBox(frame, one);
  const past = (side: "x" | "y", edge: number) =>
    new Set(
      drawing.items
        .filter(isShape)
        .filter((one) => !inside(one) && one[side] >= edge - 1)
        .map(({ id }) => id),
    );
  let next = moved(drawing, past("x", right), { x: goal.x + goal.width - right, y: 0 });
  next = moved(next, past("y", bottom), { x: 0, y: goal.y + goal.height - bottom });
  return replaced(next, { ...frame, ...goal });
}

const centred = (shape: Shape, x: number, y: number): Shape => ({
  ...shape,
  x: x - shape.width / 2,
  y: y - shape.height / 2,
});

/** Puts a shape where Tidy up reads what is meant: beside its step, after it, or in its lane. */
function put(
  drawing: Drawing,
  shape: Shape,
  is: Role | undefined,
  place: Place | undefined,
  way: Way,
): Drawing {
  const others = drawing.items.filter((item) => item.id !== shape.id);
  const shapeOn = (id: string) =>
    others.find((item): item is Shape => item.id === id && isShape(item));
  const ends = drawing.items.filter(isArrow).flatMap(({ from, to }) => {
    if (!onShape(from) || !onShape(to)) return [];
    if (to.shape === shape.id) return [{ host: shapeOn(from.shape), after: true }];
    return from.shape === shape.id ? [{ host: shapeOn(to.shape), after: false }] : [];
  });
  const found = ends.filter(({ host }) => host);
  const { host, after } = found.find((one) => one.after) ?? found[0] ?? { after: true };

  const holder = place?.holder;
  if (holder && hasGrid(holder)) {
    const { across, down } = linesOf(holder);
    const level = goesAcross(holder);
    const [first, last] = level
      ? [across[1]!, across.at(-1)!]
      : [down[1]!, down.at(-1)!];
    const lines = level ? down : across;
    const lane = place!.lane ?? 0;
    const over = (lines[lane]! + lines[lane + 1]!) / 2;
    const half = (level ? shape.width : shape.height) / 2 + 2;
    const near = host ? middle(host)[level ? "x" : "y"] + (after ? 12 : -12) : last;
    const along = Math.max(first + half, Math.min(last - half, near));
    const next = level ? centred(shape, along, over) : centred(shape, over, along);
    return replaced(drawing, next);
  }

  const inside = holder
    ? others.filter(isShape).filter((one) => one !== holder && holdsBox(holder, one))
    : others.filter(isShape);
  const near = host && (!holder || inside.includes(host)) ? host : undefined;
  const upright = way === "down" || way === "up";
  let next: Shape;
  if (near) {
    const { x, y } = middle(near);
    const step = after ? 1 : -1;
    const beside = is === "side";
    // The first free place beside it; what follows on it needs no free one.
    const spots = beside ? [1, -1, 2, -2] : [step];
    // A little further along, so what stands beside a step never turns the way of a chart.
    const on = beside ? 24 : 0;
    const tries = spots.map((by) =>
      beside === upright
        ? centred(shape, x + by * ((near.width + shape.width) / 2 + 60), y + on)
        : centred(shape, x + on, y + by * (beside ? shape.height + 40 : ROW)),
    );
    const at = upright || beside ? tries : [centred(shape, x + step * COLUMN, y)];
    next = at.find((one) => !inside.some((other) => overlaps(other, one))) ?? at[0]!;
  } else {
    const all = boxAround(inside) ?? holder;
    next = !all
      ? shape
      : upright
        ? centred(shape, middle(all).x, all.y + all.height + ROW / 2)
        : centred(shape, all.x + all.width + COLUMN / 2, middle(all).y);
  }
  const done = replaced(drawing, next);
  const frame = holder ?? (host && partOf(drawing, host)?.holder);
  return frame && !hasGrid(frame) && is !== undefined && !holdsBox(frame, next)
    ? grownTo(done, frame, next)
    : done;
}
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

function reset(item: Item, { id, text, is }: Setting): Item {
  if (isArrow(item)) return text ? { ...item, text: [{ text }] } : item;
  if (text && (hasGrid(item) || isPicture(item)))
    throw new DraftProblem(
      `"${id}" is a ${item.kind}: its words can't be changed here.`,
    );
  const { kind, color, size } = is ? LOOKS[is] : { ...item, size: null };
  const changes = is && !hasGrid(item) && !isPicture(item) && !holdsItems(item);
  const shape = changes
    ? {
        ...item,
        kind,
        color,
        width: Math.max(size![0], item.width),
        height: Math.max(size![1], item.height),
      }
    : item;
  const style = shape.text[0];
  const own = text
    ? wordsOf(text).map((run) => ({ ...(style?.bold ? { bold: true } : {}), ...run }))
    : shape.text;
  const next = fitted({ ...shape, text: own });
  const { x, y } = middle(item);
  return centred(next, x, y);
}

/** Makes a change on a sheet. What it says is checked against the text and what was there. */
export function changedBy(
  drawing: Drawing,
  change: Change,
  names: SheetNames,
  text: string,
): Drafted {
  const source = `${text}\n${wordsOn(drawing)}`;
  const checks = new Map<string, Check>();
  const ids = new Map<string, string>();
  const gone = change.remove.map((id) => names.find(drawing, id)!.id);
  let next = removed(drawing, new Set(gone));
  /** What has to find a place: new shapes, and those that move to another part. */
  const loose: { id: string; is: Role | undefined; in: string | undefined }[] = [];

  for (const one of change.set) {
    const { id } = names.find(drawing, one.id)!;
    const item = next.items.find((other) => other.id === id);
    if (!item) continue;
    next = replaced(next, reset(item, one));
    // Other words for what is there come from the same place, unless it names another.
    if (one.text) {
      const check = checked({ ...one, text: one.text }, source);
      checks.set(id, one.from ? check : { ...check, from: "" });
    }
    if (one.in || one.is === "side") loose.push({ id, is: one.is, in: one.in });
  }
  const fresh = change.add.map((one) => {
    const shape = shapeOf(one, 0, 0);
    ids.set(one.id, shape.id);
    checks.set(shape.id, checked(one, source));
    loose.push({ id: shape.id, is: one.is, in: one.in });
    return shape;
  });
  const idOf = (name: string) => ids.get(name) ?? names.find(drawing, name)!.id;
  const arrows = change.arrows.map(({ from, to, text: label }) =>
    arrowOf({ shape: idOf(from) }, { shape: idOf(to) }, label),
  );
  const before = mayTidy(drawing) ? tidied(drawing).way : null;
  const way = change.way ?? before ?? "down";
  next = { items: [...next.items, ...fresh, ...arrows] };

  // Shapes after those they follow on, so each finds the one before it in its place.
  for (const { id, is, in: part } of loose) {
    const shape = next.items.find(
      (item): item is Shape => item.id === id && isShape(item),
    );
    if (!shape) continue;
    let place = part ? placeNamed(next, part) : undefined;
    const lanes = next.items.find(
      (item): item is Gridded => item.kind === "lanes" && hasGrid(item),
    );
    if (part && !place && lanes) {
      next = withLane(next, lanes, part);
      place = placeNamed(next, part);
    }
    if (!place && lanes) {
      // In lanes everything is in one of them: that of what it is connected to.
      const near = next.items.filter(isArrow).flatMap(({ from, to }) => {
        if (!onShape(from) || !onShape(to)) return [];
        return from.shape === id ? [to.shape] : to.shape === id ? [from.shape] : [];
      });
      const host = next.items.find(
        (item): item is Shape =>
          isShape(item) && near.includes(item.id) && holdsBox(lanes, item),
      );
      const name = host && partOf(next, host)?.name;
      place = name ? placeNamed(next, name) : undefined;
    }
    next = put(next, shape, is, place, way);
  }
  // Other words alone leave everything where someone put it.
  const structure =
    change.add.length || change.arrows.length || gone.length || loose.length;
  if (change.keep || !mayTidy(next) || !(structure || change.way))
    return { drawing: next, way: null, ids, checks };
  const lay = tidied(next, null, change.way ?? before);
  return { drawing: lay.drawing, way: lay.way, ids, checks };
}

/** A drawing beside or below what is on the sheet already. */
export function placedBeside(drawing: Drawing, more: Drawing): Drawing {
  const idsOf = ({ items }: Drawing) => new Set(items.map(({ id }) => id));
  const [all, box] = [
    boxOfItems(drawing, idsOf(drawing)),
    boxOfItems(more, idsOf(more)),
  ];
  if (!all || !box) return { items: [...drawing.items, ...more.items] };
  const by = { x: all.x + all.width + 80 - box.x, y: all.y - box.y };
  return { items: [...drawing.items, ...moved(more, idsOf(more), by).items] };
}
