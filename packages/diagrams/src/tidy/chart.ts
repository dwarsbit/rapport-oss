import { moved } from "../editor/arrange";
import { boxAround, grown, isLevel, middle, touches } from "../geometry";
import type { Arrow, Box, Drawing, Point, Shape, Side } from "../model";
import { routed } from "../route";
import { shapesOf } from "../scene";
import { fitted, PADDING, wordsBox } from "../shapes";
import { layered, type Before, type Edge, type Node } from "./layers";
import {
  isBackwards,
  isTurned,
  isUpright,
  labelOf,
  type Link,
  type Unit,
  type Way,
} from "./units";

/** How an arrow goes in the chart, on the sheet. */
export interface Plan {
  way: Way;
  is: "on" | "back" | "beside";
  /** Where it turns, by turns along and across the way. */
  turns: number[];
  from: Side;
  to: Side;
}

/** Between two charts, and between a chart and the names at its side. */
const APART = 48;
const NAMES_APART = 24;
/** The least room between a step and what stands beside it. */
const BESIDE = 48;
/** Around the label of an arrow that goes to the side. */
const LABEL_ROOM = 36;

/** A box as a chart sees it: along the way of its arrows, and across. */
interface Seen {
  across: number;
  along: number;
  wide: number;
  long: number;
}
function seeing(way: Way) {
  const upright = isUpright(way);
  const flip = isBackwards(way) ? -1 : 1;
  const seen = (box: Box): Seen => {
    const { x, y } = middle(box);
    return upright
      ? { across: x, along: y * flip, wide: box.width, long: box.height }
      : { across: y, along: x * flip, wide: box.height, long: box.width };
  };
  /** Back to the sheet: from where it starts, along and across. */
  const box = (along: number, across: number, long: number, wide: number): Box => {
    const start = flip > 0 ? along : -along - long;
    return upright
      ? { x: across, y: start, width: wide, height: long }
      : { x: start, y: across, width: long, height: wide };
  };
  const [first, last] = {
    down: ["bottom", "top"],
    up: ["top", "bottom"],
    right: ["right", "left"],
    left: ["left", "right"],
  }[way] as [Side, Side];
  /** The two sides across the way, the one before the middle first. */
  const sides: [Side, Side] = upright ? ["left", "right"] : ["top", "bottom"];
  return { upright, flip, seen, box, first, last, sides };
}
type Seeing = ReturnType<typeof seeing>;

/** What stands beside a step, and the arrow to it. */
interface Aside {
  host: Unit;
  after: boolean;
  arrow: Arrow;
}
const asideGap = (arrow: Arrow, { upright }: Seeing): number => {
  const label = labelOf(arrow);
  return Math.max(
    BESIDE,
    label ? (upright ? label.width : label.height) + LABEL_ROOM : 0,
  );
};

/** What the drawing says about its own order, when it already goes the way we lay it out. */
interface Kept {
  /** Boxes beside a step, such as who was left out. */
  asides: Map<Unit, Aside>;
  /** Arrows that turn off from the line between two steps, by whether they go to the far side. */
  branches: Map<string, boolean>;
  befores: Before[];
  /** Arrows between two steps that stand level: neither comes later. */
  levels: Set<string>;
}

function keptOf(
  drawing: Drawing,
  links: readonly Link[],
  { upright, seen }: Seeing,
): Kept {
  const kept: Kept = {
    asides: new Map(),
    branches: new Map(),
    befores: [],
    levels: new Set(),
  };
  const shapes = shapesOf(drawing);
  const count = new Map<Unit, number>();
  for (const { a, b } of links)
    for (const one of [a, b]) count.set(one, (count.get(one) ?? 0) + 1);
  for (const { arrow, a, b } of links) {
    const others = links.filter((one) => one.a === a && one.b !== b);
    if (count.get(b) !== 1 || count.get(a)! < 2 || !others.length) continue;
    const [p, q] = [seen(a.box), seen(b.box)];
    const clear = Math.abs(p.across - q.across) > (p.wide + q.wide) / 2;
    const level = Math.abs(p.along - q.along) < (p.long + q.long) / 2;
    const after = q.across > p.across;
    const taken = [...kept.asides.values()].some(
      (one) => one.host === a && one.after === after,
    );
    if (clear && level && !taken) {
      kept.asides.set(b, { host: a, after, arrow });
      continue;
    }
    const [, into] = routed(arrow, shapes).sides;
    const next = others.filter((one) => seen(one.b.box).along > q.along);
    if (arrow.route !== "corners" || !into || isLevel(into) !== upright) continue;
    if (!next.length) continue;
    kept.branches.set(arrow.id, after);
    for (const one of next) kept.befores.push({ first: b.key, then: one.b.key });
  }
  const parents = new Map<Unit, Set<Unit>>();
  for (const { a, b } of links) parents.set(b, (parents.get(b) ?? new Set()).add(a));
  for (const { arrow, a, b } of links) {
    if (kept.asides.has(b) || kept.branches.has(arrow.id)) continue;
    const [p, q] = [seen(a.box), seen(b.box)];
    const siblings = [...(parents.get(a) ?? [])].some((one) =>
      parents.get(b)!.has(one),
    );
    if (siblings && Math.abs(p.along - q.along) < Math.min(p.long, q.long))
      kept.levels.add(arrow.id);
  }
  return kept;
}

/** The units that arrows connect, chart by chart, and those without arrows. */
function chartsOf(units: readonly Unit[], links: readonly Link[]) {
  const parent = new Map(units.map((unit) => [unit, unit]));
  const top = (unit: Unit): Unit => {
    const above = parent.get(unit)!;
    if (above === unit) return unit;
    const found = top(above);
    parent.set(unit, found);
    return found;
  };
  links.forEach(({ a, b }) => parent.set(top(a), top(b)));
  const sets = new Map<Unit, Unit[]>();
  for (const unit of units) sets.set(top(unit), [...(sets.get(top(unit)) ?? []), unit]);
  const all = [...sets.values()];
  const startOf = (chart: readonly Unit[]) => boxAround(chart.map(({ box }) => box))!;
  return {
    charts: all
      .filter((set) => set.length > 1)
      .sort((one, two) => {
        const [a, b] = [startOf(one), startOf(two)];
        return a.y - b.y || a.x - b.x;
      }),
    loose: all.filter((set) => set.length === 1).flat(),
  };
}

/** Where the units of one chart go, seen from its own corner, and how its arrows go. */
function placed(
  chart: readonly Unit[],
  links: readonly Link[],
  now: Seeing,
  look: Seeing,
  kept: Kept,
) {
  const { seen, box, upright } = look;
  const nodes = chart
    .filter((unit) => !kept.asides.has(unit))
    .map((unit): Node => {
      const [whole, core] = [seen(unit.box), seen(unit.core)];
      const { across, along } = now.seen(unit.box);
      return {
        id: unit.key,
        before: core.across - whole.across + whole.wide / 2,
        after: whole.across + whole.wide / 2 - core.across,
        length: whole.long,
        now: across,
        nowAlong: along,
      };
    });
  const nodeOf = new Map(nodes.map((node) => [node.id, node]));
  /** Without what stands beside it, to put that right next to it. */
  const reach = new Map(nodes.map(({ id, before, after }) => [id, { before, after }]));
  for (const [unit, { host, after, arrow }] of kept.asides) {
    const node = nodeOf.get(host.key);
    if (!node) continue;
    const { wide, long } = seen(unit.box);
    node[after ? "after" : "before"] += wide + asideGap(arrow, look);
    node.length = Math.max(node.length, long);
  }
  const edges: Edge[] = [];
  for (const { arrow, a, b } of links) {
    const [from, to] = [nodeOf.get(a.key), nodeOf.get(b.key)];
    if (!from || !to) continue;
    const label = labelOf(arrow);
    if (kept.levels.has(arrow.id)) {
      const first = now.seen(a.box).across < now.seen(b.box).across ? from : to;
      const room = reach.get(first.id)!.after + asideGap(arrow, look) - 40;
      first.after = Math.max(first.after, room);
      continue;
    }
    edges.push({
      id: arrow.id,
      from: a.key,
      to: b.key,
      aside: kept.branches.has(arrow.id),
      label: label
        ? upright
          ? { across: label.width, along: label.height }
          : { across: label.height, along: label.width }
        : undefined,
    });
  }
  const { places, turns, back } = layered(
    nodes,
    edges,
    kept.befores.filter(({ first, then }) => nodeOf.has(first) && nodeOf.has(then)),
  );
  const boxes = new Map<Unit, Box>();
  for (const unit of chart) {
    const aside = kept.asides.get(unit);
    const { key } = aside?.host ?? unit;
    const { wide, long } = seen(unit.box);
    const place = places.get(key)!;
    const { before, after } = reach.get(key)!;
    const start = !aside
      ? place.across - before
      : aside.after
        ? place.across + after + asideGap(aside.arrow, look)
        : place.across - before - asideGap(aside.arrow, look) - wide;
    const along = place.along + (nodeOf.get(key)!.length - long) / 2;
    boxes.set(unit, box(along, start, long, wide));
  }
  return { boxes, turns, back };
}

/** The first place near `box` that is clear of all others. */
function clearOf(box: Box, old: Box, others: readonly Box[]): Point {
  const by = { x: 0, y: 0 };
  for (let tries = 0; tries < 50; tries++) {
    const here = { ...box, x: box.x + by.x, y: box.y + by.y };
    const hit = others.find((one) => touches(grown(one, APART - 0.5), here));
    if (!hit) break;
    const [p, q] = [middle(hit), middle(old)];
    if (Math.abs(q.x - p.x) > Math.abs(q.y - p.y))
      by.x += hit.x + hit.width + APART - here.x;
    else by.y += hit.y + hit.height + APART - here.y;
  }
  return by;
}

/**
 * Lays out the units that arrows connect, and brings the others along. A chart stays around where
 * it was, clear of what is in `others` unless it was among those already.
 */
export function inCharts(
  drawing: Drawing,
  units: readonly Unit[],
  links: readonly Link[],
  natural: Way,
  way: Way,
  others: readonly Box[],
): { drawing: Drawing; plans: Map<string, Plan> } {
  const plans = new Map<string, Plan>();
  if (!links.length) return { drawing, plans };
  const look = seeing(way);
  const now = seeing(natural);
  const kept = keptOf(drawing, links, now);
  const { charts, loose } = chartsOf(units, links);

  const goals = new Map<Unit, Box>();
  const done: Box[] = [];
  for (const chart of charts) {
    const inside = new Set(chart);
    const own = links.filter(({ a }) => inside.has(a));
    const { boxes, turns, back } = placed(chart, own, now, look, kept);
    /* Around where it was, and clear of the charts before it. */
    const old = boxAround(chart.map(({ box }) => box))!;
    const fresh = boxAround(boxes.values())!;
    const { upright, flip, first, last, sides } = look;
    const x = Math.round(upright ? middle(old).x - middle(fresh).x : old.x - fresh.x);
    const y = Math.round(upright ? old.y - fresh.y : middle(old).y - middle(fresh).y);
    const start = { ...fresh, x: fresh.x + x, y: fresh.y + y };
    const among = others.some((one) => touches(one, old));
    const more = clearOf(start, old, among ? done : [...done, ...others]);
    const by = { x: x + more.x, y: y + more.y };
    done.push({ ...start, x: start.x + more.x, y: start.y + more.y });
    for (const [unit, box] of boxes)
      goals.set(unit, { ...box, x: box.x + by.x, y: box.y + by.y });

    for (const { arrow, b } of own) {
      const plan = (is: Plan["is"], from: Side, to: Side, at: number[] = []) =>
        plans.set(
          arrow.id,
          isTurned(arrow)
            ? { way, is, from: to, to: from, turns: at.reverse() }
            : { way, is, from, to, turns: at },
        );
      const aside = kept.asides.get(b);
      const branch = kept.branches.get(arrow.id);
      if (aside) plan("beside", sides[aside.after ? 1 : 0], sides[aside.after ? 0 : 1]);
      else if (back.has(arrow.id)) plan("back", first, last);
      else if (branch !== undefined) plan("on", first, sides[branch ? 0 : 1]);
      else if (turns.has(arrow.id))
        plan(
          "on",
          first,
          last,
          turns
            .get(arrow.id)!
            .map((value, i) =>
              i % 2 === 0
                ? value * flip + (upright ? by.y : by.x)
                : value + (upright ? by.x : by.y),
            ),
        );
    }
  }

  const sizes = namesBeside(goals, loose, now, look);
  alongside(
    goals,
    charts,
    loose.filter((unit) => !sizes.has(unit)),
    [...sizes.values()],
  );
  let next = drawing;
  for (const [unit, { x, y }] of [...goals, ...sizes])
    next = moved(next, unit.ids, { x: x - unit.box.x, y: y - unit.box.y });
  const larger = new Map([...sizes].map(([{ key }, box]) => [key, box]));
  return {
    drawing: {
      items: next.items.map((item) =>
        larger.has(item.id) ? ({ ...item, ...larger.get(item.id) } as Shape) : item,
      ),
    },
    plans,
  };
}

/**
 * The names of rows in a column at a side of the charts, such as "Screening": each goes along all
 * the rows it stood beside.
 */
function namesBeside(
  goals: ReadonlyMap<Unit, Box>,
  loose: readonly Unit[],
  { seen, upright: wasUpright }: Seeing,
  { upright }: Seeing,
): Map<Unit, Box> {
  const names = new Map<Unit, Box>();
  const inner = [...goals.keys()].map((unit) => ({ unit, ...seen(unit.box) }));
  const whole = boxAround(goals.values())!;
  const sideOf = (unit: Unit) => {
    const { across } = seen(unit.box);
    if (inner.every((one) => across < one.across - one.wide / 2)) return -1;
    return inner.every((one) => across > one.across + one.wide / 2) ? 1 : 0;
  };
  for (const side of [-1, 1]) {
    const own = columnOf(
      loose.filter((unit) => sideOf(unit) === side),
      -side,
      seen,
    ).flatMap((unit) => {
      const { shape } = unit;
      if (!shape) return [];
      const { along, long } = seen(unit.box);
      const nearest = Math.min(...inner.map((one) => Math.abs(one.along - along)));
      const rows = inner.filter(
        (one) => Math.abs(one.along - along) <= Math.max(long / 2 + 12, nearest),
      );
      const span = boxAround(rows.map((one) => goals.get(one.unit)!))!;
      return [{ unit, span, size: nameSize(shape, span, upright, wasUpright) }];
    });
    // One alone is a note, not the name of a row.
    if (own.length < 2) continue;
    const wide = Math.max(
      ...own.map(({ size }) => (upright ? size.width : size.height)),
    );
    for (const { unit, span, size } of own) {
      const { x, y } = middle(span);
      const off = NAMES_APART + wide / 2;
      const at = upright
        ? { x: side < 0 ? whole.x - off : whole.x + whole.width + off, y }
        : { x, y: side < 0 ? whole.y - off : whole.y + whole.height + off };
      names.set(unit, {
        ...size,
        x: at.x - size.width / 2,
        y: at.y - size.height / 2,
      });
    }
  }
  return names;
}

/** The names right beside a chart: none when they aren't each beside a part of their own. */
function columnOf(units: readonly Unit[], side: number, seen: Seeing["seen"]): Unit[] {
  const all = units.map((unit) => ({ unit, ...seen(unit.box) }));
  if (!all.length) return [];
  const nearest = all.reduce((a, b) => (b.across * side > a.across * side ? b : a));
  const column = all.filter(
    (one) => Math.abs(one.across - nearest.across) < (one.wide + nearest.wide) / 2,
  );
  const isApart = column.every((one) =>
    column.every(
      (other) => other === one || Math.abs(one.along - other.along) > other.long / 2,
    ),
  );
  return isApart ? column.map(({ unit }) => unit) : [];
}

/** The size of a row's name: as long as its rows, and as wide as it was, or as its words are. */
function nameSize(shape: Shape, span: Box, upright: boolean, wasUpright: boolean) {
  const { width, height } = shape;
  if (shape.kind === "text") return { width, height };
  if (upright) {
    const words = wordsBox(shape)?.width ?? 0;
    return { width: wasUpright ? width : words + 2 * PADDING, height: span.height };
  }
  const low = fitted({ ...shape, width: span.width, height: 2 * PADDING }).height;
  return { width: span.width, height: wasUpright ? low : height };
}

const apart = (a: Box, b: Box) =>
  Math.hypot(
    Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width),
    Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height),
  );

/** What has no arrows goes along with what it is nearest to; a title stays above all of it. */
function alongside(
  goals: Map<Unit, Box>,
  charts: readonly Unit[][],
  loose: readonly Unit[],
  names: readonly Box[],
) {
  const inCharts = [...goals.keys()];
  for (const unit of loose) {
    const host = inCharts.reduce((best, one) =>
      apart(one.box, unit.box) < apart(best.box, unit.box) ? one : best,
    );
    const chart = charts.find((one) => one.includes(host))!;
    const old = boxAround(chart.map(({ box }) => box))!;
    const now = boxAround(chart.map((one) => goals.get(one)!))!;
    const { box } = unit;
    const goal = goals.get(host)!;
    const here = {
      ...box,
      x: box.x + goal.x - host.box.x,
      y: box.y + goal.y - host.box.y,
    };
    const { y } = middle(box);
    const [end, bottom] = [old.y + old.height, box.y + box.height];
    if (y <= old.y) here.y = now.y - Math.max(16, old.y - bottom) - box.height;
    else if (y >= end) here.y = now.y + now.height + Math.max(16, box.y - end);
    // Above what it belongs to, or below it, and not on anything else.
    const above = y < middle(host.box).y;
    for (let tries = 0; tries < 50; tries++) {
      const hit = [...goals.values(), ...names].find((one) =>
        touches(grown(one, 15), here),
      );
      if (!hit) break;
      here.y = above ? hit.y - box.height - 16 : hit.y + hit.height + 16;
    }
    goals.set(unit, here);
  }
}
