import { isLevel, OUT } from "../geometry";
import type { Box, Point, Side } from "../model";

/** A place where a line may start or end, and the side it is on. */
export interface Port {
  side: Side;
  at: Point;
  /** What it costs to use this one, on top of the way to it. */
  extra?: number;
}
/** A level or upright part of a line that is there already. */
export type Used = readonly [Point, Point];

/** How far a line stays from what it passes, and how close it may come where it has to. */
const ROOM = 16;
const NEARLY = 13;
const LEAST = 6;
/** Two boxes this far apart have one place for a line half way between them. */
const NEAR = 160;
/** What a corner costs, in the length of a line; crossing another line, and lying on one. */
const CORNER = 30;
const CROSS = 25;
const ON_TOP = 4;
/** Lines closer to each other than this look like one. */
const APART = 8;

const rounded = (value: number) => Math.round(value * 10) / 10;

/**
 * The best line with corners from one of `from` to one of `to` that goes through none of `boxes`:
 * short, with few corners, and not on top of the lines in `used`. It first goes `stub` straight
 * out of both. Null when there is no way.
 *
 * It looks along the lines that pass the boxes at a little distance, with A*.
 */
export function around(
  from: readonly Port[],
  to: readonly Port[],
  boxes: readonly Box[],
  used: readonly Used[],
  stub: number,
): Found | null {
  return (
    search(from, to, boxes, used, stub, NEARLY) ??
    search(from, to, boxes, used, stub, LEAST)
  );
}

interface Found {
  from: Side;
  to: Side;
  points: Point[];
}

function search(
  from: readonly Port[],
  to: readonly Port[],
  boxes: readonly Box[],
  used: readonly Used[],
  stub: number,
  least: number,
): Found | null {
  const outOf = ({ side, at }: Port): Point => ({
    x: rounded(at.x + OUT[side].x * stub),
    y: rounded(at.y + OUT[side].y * stub),
  });
  const starts = from.map((port) => ({ port, at: outOf(port) }));
  const goals = to.map((port) => ({ port, at: outOf(port) }));
  const ends = [...starts, ...goals].map(({ at }) => at);
  const xs = placesOf(
    ends.map(({ x }) => x),
    boxes.map(({ x, width }) => [x, x + width]),
  );
  const ys = placesOf(
    ends.map(({ y }) => y),
    boxes.map(({ y, height }) => [y, y + height]),
  );
  const [w, h] = [xs.length, ys.length];
  const [across, down] = costs(xs, ys, boxes, used, least);

  /* Each crossing of the lines counts twice: for a line that comes in level, and upright. */
  const nodeOf = ({ port, at }: (typeof starts)[number]) =>
    (ys.indexOf(at.y) * w + xs.indexOf(at.x)) * 2 + (isLevel(port.side) ? 1 : 0);
  const goalAt = new Map(goals.map((goal, i) => [nodeOf(goal), i]));
  const startAt = new Map(starts.map((start) => [nodeOf(start), start]));
  /** At least this far to go. */
  const left = (x: number, y: number) =>
    Math.min(
      ...goals.map(({ at }) => Math.abs(at.x - xs[x]!) + Math.abs(at.y - ys[y]!)),
    );
  /* After each goal comes the last bit into the shape, which can lie on another line too. */
  const count = w * h * 2;
  const last = new Map(goals.map((goal, i) => [count + i, goal]));
  const cost = new Float64Array(count + goals.length).fill(Infinity);
  const before = new Int32Array(count + goals.length).fill(-1);
  const heap = new Heap();
  const reach = (node: number, own: number, by: number) => {
    if (own >= cost[node]!) return;
    cost[node] = own;
    before[node] = by;
    const spot = node >> 1;
    heap.push(own + (node < count ? left(spot % w, Math.floor(spot / w)) : 0), node);
  };
  for (const [node, { port, at }] of startAt)
    reach(node, onTop(port.at, at, used) + (port.extra ?? 0), -1);
  const done = new Uint8Array(count + goals.length);
  for (let node = heap.pop(); node !== undefined; node = heap.pop()) {
    if (done[node]) continue;
    done[node] = 1;
    const end = last.get(node);
    if (end) {
      const points: Point[] = [end.port.at];
      let first = node;
      for (let at = before[node]!; at >= 0; at = before[at]!) {
        const spot = at >> 1;
        points.push({ x: xs[spot % w]!, y: ys[Math.floor(spot / w)]! });
        first = at;
      }
      const { port } = startAt.get(first)!;
      points.push(port.at);
      return { from: port.side, to: end.port.side, points: points.reverse() };
    }
    const own = cost[node]!;
    const goal = goalAt.get(node);
    if (goal !== undefined) {
      const { port, at } = goals[goal]!;
      reach(count + goal, own + onTop(at, port.at, used) + (port.extra ?? 0), node);
    }
    const spot = node >> 1;
    const [x, y] = [spot % w, Math.floor(spot / w)];
    reach(node ^ 1, own + CORNER, node);
    if (node & 1) {
      if (x + 1 < w) reach(node + 2, own + across[spot]!, node);
      if (x) reach(node - 2, own + across[spot - 1]!, node);
    } else {
      if (y + 1 < h) reach(node + 2 * w, own + down[spot]!, node);
      if (y) reach(node - 2 * w, own + down[spot - w]!, node);
    }
  }
  return null;
}

/** What it costs to share the first or last bit with other lines: half as much as elsewhere. */
function onTop(from: Point, to: Point, used: readonly Used[]): number {
  const isAcross = Math.abs(from.y - to.y) < 0.5;
  const [axis, other] = isAcross ? (["x", "y"] as const) : (["y", "x"] as const);
  const [low, high] = [Math.min(from[axis], to[axis]), Math.max(from[axis], to[axis])];
  return used.reduce((sum, [a, b]) => {
    if (Math.abs(a[other] - b[other]) >= 0.5) return sum;
    if (Math.abs(a[other] - from[other]) >= APART) return sum;
    const both =
      Math.min(high, Math.max(a[axis], b[axis])) -
      Math.max(low, Math.min(a[axis], b[axis]));
    return sum + (Math.max(0, both) * ON_TOP) / 2;
  }, 0);
}

/** Where a line may go along one axis: past the boxes, half way between two, and to the ends. */
function placesOf(
  ends: readonly number[],
  boxes: readonly (readonly [number, number])[],
): number[] {
  const all = new Set(ends);
  for (const [low, high] of boxes) {
    for (const by of [ROOM, 2 * ROOM]) {
      all.add(rounded(low - by));
      all.add(rounded(high + by));
    }
    for (const [other] of boxes)
      if (other > high && other - high < NEAR) all.add(rounded((other + high) / 2));
  }
  return [...all].sort((a, b) => a - b);
}

/** What each step to the next place costs, level and upright: endless through a box. */
function costs(
  xs: readonly number[],
  ys: readonly number[],
  boxes: readonly Box[],
  used: readonly Used[],
  least: number,
): [Float64Array, Float64Array] {
  const [w, h] = [xs.length, ys.length];
  const [across, down] = [new Float64Array(w * h), new Float64Array(w * h)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      across[y * w + x] = (xs[x + 1] ?? Infinity) - xs[x]!;
      down[y * w + x] = (ys[y + 1] ?? Infinity) - ys[y]!;
    }
  /** The first place past a value. */
  const past = (places: readonly number[], value: number) => {
    let [low, high] = [0, places.length];
    while (low < high) {
      const half = (low + high) >> 1;
      if (places[half]! > value) high = half;
      else low = half + 1;
    }
    return low;
  };
  for (const box of boxes) {
    const [x0, x1] = [
      past(xs, box.x - least),
      past(xs, box.x + box.width + least - 0.01),
    ];
    const [y0, y1] = [
      past(ys, box.y - least),
      past(ys, box.y + box.height + least - 0.01),
    ];
    for (let y = y0; y < y1; y++)
      for (let x = Math.max(0, x0 - 1); x < x1; x++) across[y * w + x] = Infinity;
    for (let x = x0; x < x1; x++)
      for (let y = Math.max(0, y0 - 1); y < y1; y++) down[y * w + x] = Infinity;
  }
  /** Adds what a line on `at` from `low` to `high` costs those along it and across it. */
  const add = (
    [at, low, high]: readonly [number, number, number],
    [mine, own, one]: readonly [readonly number[], Float64Array, number],
    [theirs, other, two]: readonly [readonly number[], Float64Array, number],
  ) => {
    const from = Math.max(0, past(mine, low) - 1);
    const to = past(mine, high);
    for (let j = past(theirs, at - APART); j < theirs.length; j++) {
      if (theirs[j]! >= at + APART) break;
      for (let i = from; i < to && i + 1 < mine.length; i++) {
        const both = Math.min(high, mine[i + 1]!) - Math.max(low, mine[i]!);
        if (both > 0) own[j * two + i * one]! += both * ON_TOP;
      }
    }
    const j = past(theirs, at) - 1;
    if (j < 0) return;
    for (let i = from; i < to; i++)
      if (mine[i]! > low && mine[i]! < high) other[j * two + i * one]! += CROSS;
  };
  for (const [a, b] of used) {
    const alongX = [xs, across, 1] as const;
    const alongY = [ys, down, w] as const;
    if (Math.abs(a.y - b.y) < 0.5)
      add([a.y, Math.min(a.x, b.x), Math.max(a.x, b.x)], alongX, [ys, down, w]);
    else add([a.x, Math.min(a.y, b.y), Math.max(a.y, b.y)], alongY, [xs, across, 1]);
  }
  return [across, down];
}

/** Gives back what costs the least first. */
class Heap {
  private readonly all: (readonly [cost: number, node: number])[] = [];

  push(cost: number, node: number) {
    const { all } = this;
    let at = all.length;
    while (at) {
      const up = (at - 1) >> 1;
      if (all[up]![0] <= cost) break;
      all[at] = all[up]!;
      at = up;
    }
    all[at] = [cost, node];
  }

  pop(): number | undefined {
    const { all } = this;
    const first = all[0];
    const last = all.pop();
    if (!first || !last) return undefined;
    if (!all.length) return first[1];
    let at = 0;
    for (;;) {
      let next = 2 * at + 1;
      if (next >= all.length) break;
      if (next + 1 < all.length && all[next + 1]![0] < all[next]![0]) next++;
      if (all[next]![0] >= last[0]) break;
      all[at] = all[next]!;
      at = next;
    }
    all[at] = last;
    return first[1];
  }
}
