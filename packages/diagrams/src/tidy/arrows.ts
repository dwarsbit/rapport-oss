import {
  boxOf,
  distance,
  grown,
  holdsBox,
  isLevel,
  middle,
  pointsOn,
  touches,
} from "../geometry";
import {
  holdsItems,
  isArrow,
  isPicture,
  onShape,
  SIDES,
  type Arrow,
  type Box,
  type Drawing,
  type Head,
  type OnShape,
  type Point,
  type Shape,
  type Side,
} from "../model";
import { lengthOf, lengthOfAll, onLine, routed, stubOf } from "../route";
import { boundsOf, drawnArrow, shapesOf } from "../scene";
import { onSide } from "../shapes";
import { around, type Port, type Used } from "./around";
import type { Plan } from "./chart";
import { isUpright } from "./units";

type Shapes = ReadonlyMap<string, Shape>;
/** An arrow from one shape to another. */
type Joining = Arrow & { from: OnShape; to: OnShape };

/** How close a line may pass by. One that slants needs more to be seen as passing by. */
const PASSING = 2;
const SLANTING = 10;

/**
 * The arrows with these ids in their new places: as the chart planned them, and around the shapes
 * in their way.
 */
export function led(
  drawing: Drawing,
  ids: ReadonlySet<string>,
  plans: ReadonlyMap<string, Plan>,
): Drawing {
  const shapes = shapesOf(drawing);
  const mine = drawing.items.filter(
    (item): item is Joining =>
      isArrow(item) &&
      ids.has(item.id) &&
      onShape(item.from) &&
      onShape(item.to) &&
      item.from.shape !== item.to.shape &&
      shapes.has(item.from.shape) &&
      shapes.has(item.to.shape) &&
      // A message of a sequence stays level.
      !onLine(item.from, shapes.get(item.from.shape)!) &&
      !onLine(item.to, shapes.get(item.to.shape)!),
  );
  if (!mine.length) return drawing;
  const leaving = new Map<string, number>();
  for (const { from } of mine)
    leaving.set(from.shape, (leaving.get(from.shape) ?? 0) + 1);

  const next = new Map<string, Joining>();
  /** The lines of the arrows that are done, and of those that stay: others keep off them. */
  const used: Used[] = [];
  const lines = new Map<string, Used[]>();
  const ends: End[] = [];
  const lay = (arrow: Arrow) => {
    const points = pointsOn(routed(arrow, shapes).pieces);
    ends.push({ at: points[0]!, head: arrow.startHead });
    ends.push({ at: points.at(-1)!, head: arrow.endHead });
    const own = points.slice(1).flatMap((b, i): Used[] => {
      const a = points[i]!;
      return Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5 ? [[a, b]] : [];
    });
    used.push(...own);
    lines.set(arrow.id, own);
  };
  const settle = (arrow: Joining) => {
    lay(arrow);
    next.set(arrow.id, arrow);
  };
  const led = new Set(mine.map(({ id }) => id));
  for (const item of drawing.items) if (isArrow(item) && !led.has(item.id)) lay(item);

  const places = spreadEnds(mine, plans, shapes);
  const cornered = byCorners(mine, plans, shapes);
  const later: Joining[] = [];
  for (const old of mine) {
    const arrow: Joining = {
      ...old,
      from: bare(old.from),
      to: bare(old.to),
      tracks: [],
      through: [],
    };
    const plan = plans.get(old.id);
    const hasRow = old.from.row !== undefined || old.to.row !== undefined;
    if (arrow.route !== "corners") settle(bent(arrow, plan, shapes));
    else if (hasRow && !inTheWay(arrow, shapes)) settle(arrow);
    else if (hasRow || !plan || plan.is === "back") later.push(arrow);
    else {
      const { from, to } = places.get(arrow.id) ?? {};
      const planned = cornered.get(arrow.id) ?? {
        ...arrow,
        from: { ...arrow.from, side: plan.from, ...from },
        to: { ...arrow.to, side: plan.to, ...to },
        tracks: plan.turns,
      };
      if (!inTheWay(planned, shapes)) settle(simplest(planned, shapes));
      else later.push(arrow);
    }
  }
  for (const arrow of later)
    settle(search(arrow, plans.get(arrow.id), shapes, used, ends));
  return {
    items: drawing.items.map((item) =>
      led.has(item.id)
        ? labelled(
            next.get(item.id)!,
            shapes,
            (id) => leaving.get(id) ?? 0,
            [...lines].flatMap(([id, own]) => (id === item.id ? [] : own)),
          )
        : item,
    ),
  };
}

const bare = ({ shape, row }: OnShape): OnShape =>
  row === undefined ? { shape } : { shape, row };
/** Its box, with the labels around a picture. */
const roomOf = (shape: Shape, shapes: Shapes): Box =>
  isPicture(shape) ? boundsOf(shape, shapes) : shape;

/**
 * From a decision, what goes to a side leaves by the corner at that side: when each arrow that
 * goes to a side has a corner of its own.
 */
function byCorners(
  arrows: readonly Joining[],
  plans: ReadonlyMap<string, Plan>,
  shapes: Shapes,
): Map<string, Joining> {
  const all = new Map<string, Joining>();
  const leaving = new Map<string, Joining[]>();
  for (const arrow of arrows) {
    const { shape } = arrow.from;
    if (shapes.get(shape)!.kind !== "diamond" || arrow.route !== "corners") continue;
    if (plans.has(arrow.id)) leaving.set(shape, [...(leaving.get(shape) ?? []), arrow]);
  }
  for (const own of leaving.values()) {
    const taken = own.flatMap(({ id }) => {
      const plan = plans.get(id)!;
      return plan.is === "beside" ? [plan.from] : [];
    });
    const led = own.flatMap((arrow) => byCorner(arrow, plans.get(arrow.id)!, shapes));
    const sides = [...taken, ...led.map(({ from }) => from.side)];
    if (own.length < 2 || new Set(sides).size < sides.length) continue;
    if (led.some((arrow) => inTheWay(arrow, shapes))) continue;
    led.forEach((arrow) => all.set(arrow.id, arrow));
  }
  return all;
}

function byCorner(arrow: Joining, plan: Plan, shapes: Shapes): Joining[] {
  if (plan.is !== "on" || !plan.turns.length) return [];
  const [a, b] = [shapes.get(arrow.from.shape)!, shapes.get(arrow.to.shape)!];
  const upright = isUpright(plan.way);
  const axis = upright ? "x" : "y";
  const own = middle(a)[axis];
  const goal = plan.turns[1] ?? middle(b)[axis];
  if (Math.abs(goal - own) <= (upright ? a.width : a.height) / 2 + 24) return [];
  const sides: [Side, Side] = upright ? ["left", "right"] : ["top", "bottom"];
  return [
    {
      ...arrow,
      from: { ...bare(arrow.from), side: sides[goal < own ? 0 : 1] },
      to: { ...bare(arrow.to), side: plan.to },
      tracks: plan.turns.slice(1),
      through: [],
    },
  ];
}

/**
 * Arrows share one place on a side of a shape, unless their heads there differ: those would be
 * drawn on top of each other, so they get places beside each other.
 */
function spreadEnds(
  arrows: readonly Joining[],
  plans: ReadonlyMap<string, Plan>,
  shapes: Shapes,
): Map<string, { from?: { at: number }; to?: { at: number } }> {
  const ends = new Map<string, { id: string; name: "from" | "to"; goal: number }[]>();
  const heads = new Map<string, Set<Head>>();
  for (const arrow of arrows) {
    const plan = plans.get(arrow.id);
    if (plan?.is !== "on" || arrow.route !== "corners") continue;
    for (const [name, other] of [
      ["from", "to"],
      ["to", "from"],
    ] as const) {
      const key = `${arrow[name].shape} ${plan[name]}`;
      const goal = middle(shapes.get(arrow[other].shape)!)[
        isLevel(plan[name]) ? "y" : "x"
      ];
      ends.set(key, [...(ends.get(key) ?? []), { id: arrow.id, name, goal }]);
      const head = name === "from" ? arrow.startHead : arrow.endHead;
      heads.set(key, (heads.get(key) ?? new Set()).add(head));
    }
  }
  const places = new Map<string, { from?: { at: number }; to?: { at: number } }>();
  for (const [key, all] of ends) {
    if (heads.get(key)!.size < 2) continue;
    all.sort((a, b) => a.goal - b.goal);
    all.forEach(({ id, name }, i) =>
      places.set(id, {
        ...places.get(id),
        [name]: { at: (i + 1) / (all.length + 1) },
      }),
    );
  }
  return places;
}

/** A straight or curved arrow stays one, and bends where it would go through something. */
function bent(arrow: Joining, plan: Plan | undefined, shapes: Shapes): Joining {
  if (!inTheWay(arrow, shapes)) return arrow;
  const { way, turns } = plan ?? { way: "down", turns: [] };
  const through = turns.flatMap((value, i): Point[] => {
    const [before, after] = [turns[i - 1], turns[i + 1]];
    if (i % 2 === 0 || before === undefined) return [];
    const along = (before + (after ?? before)) / 2;
    return [isUpright(way) ? { x: value, y: along } : { x: along, y: value }];
  });
  const planned = { ...arrow, through };
  if (through.length && !inTheWay(planned, shapes)) return planned;
  const found = around(
    ...portsOf(arrow, plan, shapes),
    boxesFor(arrow, shapes),
    [],
    stubOf(arrow),
  );
  if (!found) return arrow;
  let led = { ...arrow, through: cornersOf(found.points).slice(1, -1) };
  if (inTheWay(led, shapes)) return arrow;
  // As a string that is pulled tight: only the points it can't do without.
  for (let i = 0; i < led.through.length;) {
    const less = { ...led, through: led.through.filter((_, at) => at !== i) };
    if (inTheWay(less, shapes)) i++;
    else led = less;
  }
  return led;
}

/** The best way around everything, from and to any side. */
function search(
  arrow: Joining,
  plan: Plan | undefined,
  shapes: Shapes,
  used: readonly Used[],
  ends: readonly End[],
): Joining {
  const found = around(
    ...portsOf(arrow, plan, shapes, ends),
    boxesFor(arrow, shapes),
    used,
    stubOf(arrow),
  );
  if (!found) return arrow;
  const { from, to, points } = found;
  // The last corner is where the line comes to its end.
  const tracks = cornersOf(points)
    .slice(1, -2)
    .map(({ x, y }, i) => (isLevel(from) === (i % 2 === 0) ? x : y));
  return simplest(
    {
      ...arrow,
      from: { ...arrow.from, side: from },
      to: { ...arrow.to, side: to },
      tracks,
    },
    shapes,
  );
}

/** Where an arrow that is done starts or ends, and what is drawn there. */
interface End {
  at: Point;
  head: Head;
}
/**
 * What it costs to end where an arrow with another head does: as much as two corners. Two lines
 * that share the last bit would seem to have both heads.
 */
const MIXED = 60;

/** Where an arrow may leave its first shape and come to its last one. */
function portsOf(
  arrow: Joining,
  plan: Plan | undefined,
  shapes: Shapes,
  ends: readonly End[] = [],
): [from: Port[], to: Port[]] {
  const portsAt = (name: "from" | "to"): Port[] => {
    const end = arrow[name];
    const head = name === "from" ? arrow.startHead : arrow.endHead;
    const extraAt = (at: Point) =>
      ends.some((one) => one.head !== head && distance(one.at, at) < 1) ? MIXED : 0;
    const shape = shapes.get(end.shape)!;
    // Back to an earlier step it goes by the side, out of the way of the arrows that go on.
    const back = plan?.is === "back";
    const level = end.row !== undefined || (back && isUpright(plan.way));
    const sides: readonly Side[] = level
      ? ["left", "right"]
      : back
        ? ["top", "bottom"]
        : SIDES;
    return sides.map((side) => {
      if (end.row === undefined) {
        const at = onSide(shape, side);
        return { side, at, extra: extraAt(at) };
      }
      const sided = { ...arrow, [name]: { ...end, side } };
      const { pieces } = routed(sided, shapes);
      return { side, at: name === "from" ? pieces[0]!.from : pieces.at(-1)!.to };
    });
  };
  return [portsAt("from"), portsAt("to")];
}

/** Without points that aren't corners. */
function cornersOf(points: readonly Point[]): Point[] {
  const same = (a: number, b: number) => Math.abs(a - b) < 0.2;
  const kept: Point[] = [];
  for (const point of points) {
    const [one, two] = [kept.at(-2), kept.at(-1)];
    if (two && same(two.x, point.x) && same(two.y, point.y)) continue;
    const inLine = (axis: "x" | "y") =>
      one && two && same(one[axis], two[axis]) && same(two[axis], point[axis]);
    if (inLine("x") || inLine("y")) kept.pop();
    kept.push(point);
  }
  return kept;
}

/** Without the sides and turns it would choose itself: then it follows when a shape moves. */
function simplest(arrow: Joining, shapes: Shapes): Joining {
  const lineOf = (one: Arrow) =>
    pointsOn(routed(one, shapes).pieces)
      .map(({ x, y }) => `${Math.round(x)} ${Math.round(y)}`)
      .join();
  const goal = lineOf(arrow);
  const own = { ...arrow, tracks: [] };
  const loose = { ...own, from: bare(arrow.from), to: bare(arrow.to) };
  return [loose, own].find((one) => lineOf(one) === goal) ?? arrow;
}

/** What an arrow has to go around: not the frames it is in, nor what is written on its shapes. */
function boxesFor({ from, to }: Joining, shapes: Shapes): Box[] {
  const ends = [shapes.get(from.shape)!, shapes.get(to.shape)!];
  return [...shapes.values()]
    .filter((shape) => {
      if (ends.includes(shape)) return true;
      if (holdsItems(shape)) return !ends.some((end) => holdsBox(shape, end));
      return shape.kind !== "text" || !ends.some((end) => touches(shape, end));
    })
    .filter((shape) => !ends.some((end) => end !== shape && holdsBox(end, shape)))
    .map((shape) => (ends.includes(shape) ? shape : roomOf(shape, shapes)));
}

/** Whether a line goes through a shape. It may come to its own ones, but not through them. */
export function inTheWay(arrow: Joining, shapes: Shapes): boolean {
  const points = pointsOn(routed(arrow, shapes).pieces);
  const own: readonly Box[] = [
    shapes.get(arrow.from.shape)!,
    shapes.get(arrow.to.shape)!,
  ];
  const near = arrow.route === "corners" ? PASSING : SLANTING;
  // A level line has no height, and still touches what it is on.
  const whole = grown(boxOf(points)!, 1);
  return boxesFor(arrow, shapes).some((box) => {
    const room = grown(box, own.includes(box) ? -3 : near);
    if (!touches(room, whole)) return false;
    return points.slice(1).some((point, i) => passes(points[i]!, point, room));
  });
}

/** Whether a line between two points goes through a box. */
function passes(a: Point, b: Point, box: Box): boolean {
  let [low, high] = [0, 1];
  for (const [axis, size] of [
    ["x", "width"],
    ["y", "height"],
  ] as const) {
    const by = b[axis] - a[axis];
    const [from, to] = [box[axis] - a[axis], box[axis] + box[size] - a[axis]];
    if (Math.abs(by) < 1e-9) {
      if (from >= 0 || to <= 0) return false;
      continue;
    }
    low = Math.max(low, Math.min(from / by, to / by));
    high = Math.min(high, Math.max(from / by, to / by));
  }
  return high > low;
}

/** A label goes on a part of the line that is its own, and not on a shape or another line. */
function labelled(
  arrow: Joining,
  shapes: Shapes,
  leaving: (id: string) => number,
  others: readonly Used[],
): Arrow {
  if (!arrow.text.length) return arrow;
  if (arrow.route !== "corners") return { ...arrow, labelAt: 0.5 };
  const { pieces } = routed(arrow, shapes);
  const whole = lengthOfAll(pieces);
  const boxes = boxesFor(arrow, shapes);
  const lines = others.map((ends) => boxOf(ends)!);
  /** Whether the label is clear of these, at a place on the line. */
  const clearOf = (all: readonly Box[]) => (labelAt: number) => {
    const label = grown(drawnArrow({ ...arrow, labelAt }, shapes).label, -3);
    return !all.some((box) => touches(label, box));
  };
  const { label } = drawnArrow(arrow, shapes);
  let at = 0;
  const parts = pieces.flatMap((piece) => {
    const [start, length] = [at, lengthOf(piece)];
    at += length;
    if ("a" in piece) return [];
    const level = Math.abs(piece.to.x - piece.from.x) > 1;
    const room = length - (level ? label.width : label.height);
    // Half way between its start and its head.
    const head = at >= whole - 0.01 && arrow.endHead !== "none" ? 4 : 0;
    const place = (by: number) => Math.max(0, (start + length * by - head) / whole);
    return [{ room, places: [0.5, 0.3, 0.7].map(place) }];
  });
  // Yes and no stand at the decision, another label where its line goes in.
  const from = shapes.get(arrow.from.shape)!;
  const shared = from.kind !== "diamond" && leaving(from.id) > 1;
  if (shared) parts.reverse();
  const roomy = parts.filter(({ room }) => room > 8);
  const longest = parts.reduce((one, two) => (two.room > one.room ? two : one));
  const all = [...roomy, longest, ...parts].flatMap(({ places }) => places);
  const labelAt = all.find(clearOf([...boxes, ...lines])) ?? all.find(clearOf(boxes));
  return { ...arrow, labelAt: labelAt ?? all[0]! };
}
