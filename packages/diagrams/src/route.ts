import {
  boxOf,
  distance,
  grown,
  isCurve,
  isLevel,
  middle,
  mix,
  OUT,
  part,
  pointOn,
  type Piece,
} from "./geometry";
import {
  hasGrid,
  onShape,
  SIDES,
  type Arrow,
  type Box,
  type End,
  type Gridded,
  type Head,
  type OnShape,
  type Point,
  type Shape,
  type Side,
} from "./model";
import { boxOfCell } from "./grid";
import { LIFE, onSide, towards } from "./shapes";

/** An arrow with its ends in place, before its heads are drawn. */
export interface Routed {
  pieces: Piece[];
  /** Where the corners are, for a line with corners: what `tracks` gives, or what we chose. */
  corners: Point[];
  /** The sides its ends are on, where it has any. */
  sides: readonly [Side | null, Side | null];
  /** The places of the inner parts of a line with corners. */
  tracks: number[];
}

/** How far a line goes straight out of a shape before it turns. */
const STUB = 20;
/** The same with room for long heads, so a line doesn't turn inside them. */
export const stubOf = ({ startHead, endHead, lineWidth }: Arrow): number =>
  Math.max(
    STUB,
    ...[startHead, endHead]
      .filter((head) => head !== "open" && head !== "filled")
      .map((head) => headLength(head, lineWidth) + CORNER + 1),
  );

export function headLength(head: Head, width: number): number {
  switch (head) {
    case "none":
    case "dot":
      return 0;
    case "open":
      return 5 + width * 2.4;
    case "filled":
      return 6 + width * 2.6;
    case "triangle":
      return 9 + width * 3;
    case "diamond":
    case "diamondOpen":
      return 13 + width * 3;
    default:
      return 17 + width * 3;
  }
}
const CORNER = 8;
/** Shapes that are this little out of line still get a straight arrow. */
const NEARLY = 12;

const shapeOf = (end: End, shapes: ReadonlyMap<string, Shape>) =>
  onShape(end) ? (shapes.get(end.shape) ?? null) : null;

/** Whether an end is on the line under a lifeline's box. */
export const onLine = (end: End, shape: Shape | null): boolean =>
  shape?.kind === "lifeline" && end.side !== undefined && isLevel(end.side);

/** The room an end's shape takes: what a line goes around. */
function spot(end: End, shape: Shape | null): Box {
  if (!shape) {
    const { x, y } = onShape(end) ? { x: 0, y: 0 } : end;
    return { x, y, width: 0, height: 0 };
  }
  // The line of a lifeline can be crossed.
  if (onLine(end, shape)) return { ...shape, x: middle(shape).x, width: 0 };
  return shape;
}

/** An end on a row: at the side that faces the other end, half way down the row. */
function onRow(shape: Gridded, end: OnShape, row: number, other: Box | null): OnShape {
  const { y, height } = boxOfCell(shape, { row, column: 0 });
  const isLeft = other !== null && middle(other).x < middle(shape).x;
  return {
    shape: end.shape,
    side: end.side ?? (isLeft ? "left" : "right"),
    at: (y + height / 2 - shape.y) / shape.height,
  };
}

/** An arrow and the shapes it holds on to, as its route sees them. */
interface Ends {
  arrow: Arrow;
  a: Shape | null;
  b: Shape | null;
  /** Both ends are on the same shape. */
  itself: boolean;
}

function endsOf(arrow: Arrow, shapes: ReadonlyMap<string, Shape>): Ends {
  const [a, b] = [shapeOf(arrow.from, shapes), shapeOf(arrow.to, shapes)];
  const itself = a !== null && a === b;
  const seen = (end: End, shape: Shape | null, far: End, other: Shape | null) => {
    if (shape && hasGrid(shape) && onShape(end) && end.row !== undefined)
      return {
        end: onRow(shape, end, end.row, itself ? null : spot(far, other)),
        shape,
      };
    if (shape?.kind !== "lifeline") return { end, shape };
    // Without a place on the line, it goes to the box at the top.
    if (!onLine(end, shape))
      return end.side === "bottom"
        ? { end, shape }
        : { end, shape: { ...shape, kind: "rectangle" as const, height: LIFE } };
    if (itself) return { end, shape };
    // The two may have changed places since the message was drawn.
    const there = other ? middle(other).x : null;
    const x = middle(shape).x;
    if (there === null || there === x) return { end, shape };
    return { end: { ...end, side: there > x ? "right" : "left" } as End, shape };
  };
  const [from, to] = [
    seen(arrow.from, a, arrow.to, b),
    seen(arrow.to, b, arrow.from, a),
  ];
  return {
    arrow: { ...arrow, from: from.end, to: to.end },
    a: from.shape,
    b: to.shape,
    itself,
  };
}

export function routed(own: Arrow, shapes: ReadonlyMap<string, Shape>): Routed {
  const ends = endsOf(own, shapes);
  const { arrow, a, b, itself } = ends;
  const { from, to, route, through } = arrow;
  if (route === "corners") return withCorners(ends);

  if (route === "straight" && !itself) {
    const goal = (end: End, shape: Shape | null) =>
      shape && !end.side ? middle(shape) : placeOf(end, shape, end.side ?? "top");
    const start =
      a && !from.side
        ? towards(a, through[0] ?? goal(to, b))
        : placeOf(from, a, from.side ?? "top");
    const stop =
      b && !to.side
        ? towards(b, through.at(-1) ?? goal(from, a))
        : placeOf(to, b, to.side ?? "top");
    const points = [start, ...through, stop];
    return {
      pieces: points.slice(1).map((point, i) => ({ from: points[i]!, to: point })),
      corners: through,
      sides: [from.side ?? null, to.side ?? null],
      tracks: [],
    };
  }

  // A curve goes to the points it passes through first, if there are any.
  const near = (point: Point | undefined) => point && { ...point, width: 0, height: 0 };
  const [boxA, boxB] = [spot(from, a), spot(to, b)];
  const [sideA] = itself
    ? [from.side ?? "right"]
    : facing(boxA, near(through[0]) ?? boxB, from.side);
  const sideB = itself
    ? (to.side ?? "top")
    : facing(boxB, near(through.at(-1)) ?? boxA, to.side)[0];
  const [start, stop] = [placeOf(from, a, sideA), placeOf(to, b, sideB)];
  const free = { a: !a && !from.side, b: !b && !to.side };
  return {
    pieces: curve(
      [start, ...through, stop],
      free.a ? null : sideA,
      free.b ? null : sideB,
      // Back to where it came from, it needs room to be seen.
      itself ? 60 : 24,
    ),
    corners: through,
    sides: [sideA, sideB],
    tracks: [],
  };
}

const placeOf = (end: End, shape: Shape | null, side: Side): Point =>
  shape
    ? onSide(shape, side, onShape(end) ? end.at : undefined)
    : onShape(end)
      ? { x: 0, y: 0 }
      : { x: end.x, y: end.y };

/** The sides two boxes turn to each other: along the way they are furthest apart. */
function facing(a: Box, b: Box, own?: Side): [Side, Side] {
  const right = b.x - (a.x + a.width);
  const left = a.x - (b.x + b.width);
  const below = b.y - (a.y + a.height);
  const above = a.y - (b.y + b.height);
  const [level, upright] = [Math.max(left, right), Math.max(above, below)];
  const pair: [Side, Side] =
    upright >= level
      ? below >= above
        ? ["bottom", "top"]
        : ["top", "bottom"]
      : right >= left
        ? ["right", "left"]
        : ["left", "right"];
  return own ? [own, pair[1]] : pair;
}

/** A smooth line through points, leaving straight from the sides it starts and ends on. */
function curve(
  points: Point[],
  sideA: Side | null,
  sideB: Side | null,
  least: number,
): Piece[] {
  const last = points.length - 1;
  const slope = (i: number): Point => {
    const [before, after] = [
      points[Math.max(0, i - 1)]!,
      points[Math.min(last, i + 1)]!,
    ];
    return { x: (after.x - before.x) / 2, y: (after.y - before.y) / 2 };
  };
  const reach = (one: Point, two: Point) =>
    Math.min(160, Math.max(least, distance(one, two) * 0.45));
  return points.slice(1).map((to, i) => {
    const from = points[i]!;
    const far = reach(from, to);
    const handle = (point: Point, side: Side | null, at: number, sign: number) => {
      if (side)
        return { x: point.x + OUT[side].x * far, y: point.y + OUT[side].y * far };
      if (last === 1) return mix(from, to, sign > 0 ? 1 / 3 : 2 / 3);
      const { x, y } = slope(at);
      return { x: point.x + (sign * x) / 3, y: point.y + (sign * y) / 3 };
    };
    return {
      from,
      a: handle(from, i === 0 ? sideA : null, i, 1),
      b: handle(to, i + 1 === last ? sideB : null, i + 1, -1),
      to,
    };
  });
}

/* ---------- Corners ---------- */

/** The corners of a line that turns at `tracks`: by turns a height and a place from the left. */
function along(
  start: Point,
  sideA: Side,
  tracks: readonly number[],
  stop: Point,
): Point[] {
  const points = [start];
  let at = start;
  let level = isLevel(sideA);
  for (const track of tracks) {
    at = level ? { x: track, y: at.y } : { x: at.x, y: track };
    points.push(at);
    level = !level;
  }
  points.push(level ? { x: stop.x, y: at.y } : { x: at.x, y: stop.y }, stop);
  return points;
}

/** Whether this many turns bring a line from one side to the other. */
const reaches = (sideA: Side, sideB: Side, turns: number) =>
  (isLevel(sideA) === isLevel(sideB)) === (turns % 2 === 1);

function withCorners({ arrow, a, b, itself }: Ends): Routed {
  const { from, to } = arrow;
  const [boxA, boxB] = [spot(from, a), spot(to, b)];

  const best = (() => {
    if (itself) return route(from.side ?? "right", to.side ?? "top");
    const [autoA, autoB] = facing(boxA, boxB);
    if (!from.side && !to.side) return route(autoA, autoB);
    // One side is fixed: the other is the one that gives the best line.
    const all = (from.side ? [from.side] : SIDES).flatMap((one) =>
      (to.side ? [to.side] : SIDES).map((two) => route(one, two)),
    );
    return all.reduce((least, one) => (one.cost < least.cost ? one : least));
  })();

  function route(sideA: Side, sideB: Side) {
    let [start, stop] = [placeOf(from, a, sideA), placeOf(to, b, sideB)];
    // Two shapes nearly under each other: one straight line, where the smaller one has its middle.
    if (!itself && isLevel(sideA) === isLevel(sideB) && sideA !== sideB) {
      const axis = isLevel(sideA) ? "y" : "x";
      const size = isLevel(sideA) ? "height" : "width";
      const off = Math.abs(start[axis] - stop[axis]);
      const loose = (end: End, shape: Shape | null) =>
        shape !== null && onShape(end) && end.at === undefined;
      if (off > 0 && off <= NEARLY && !arrow.tracks.length) {
        const smallA = !loose(from, a) || (loose(to, b) && boxA[size] <= boxB[size]);
        const [box, value] = smallA ? [boxB, start[axis]] : [boxA, stop[axis]];
        const at = (value - box[axis]) / box[size];
        if (at > 0.1 && at < 0.9) {
          if (smallA && loose(to, b)) stop = onSide(b!, sideB, at);
          else if (!smallA && loose(from, a)) start = onSide(a!, sideA, at);
        }
      }
    }
    if (arrow.tracks.length && reaches(sideA, sideB, arrow.tracks.length))
      return { sideA, sideB, start, stop, tracks: arrow.tracks, cost: 0 };
    return {
      sideA,
      sideB,
      start,
      stop,
      ...chosen(start, sideA, boxA, stop, sideB, boxB, stubOf(arrow)),
    };
  }

  const { sideA, sideB, start, stop, tracks } = best;
  const corners = along(start, sideA, tracks, stop);
  return {
    pieces: rounded(tidy(corners)),
    corners: corners.slice(1, -1),
    sides: [sideA, sideB],
    tracks: [...tracks],
  };
}

/** The best turns: short, with few corners, out of both shapes and not through them. */
function chosen(
  start: Point,
  sideA: Side,
  boxA: Box,
  stop: Point,
  sideB: Side,
  boxB: Box,
  stub: number,
): { tracks: number[]; cost: number } {
  const places = (axis: "x" | "y", size: "width" | "height") => {
    const [a0, a1] = [boxA[axis], boxA[axis] + boxA[size]];
    const [b0, b1] = [boxB[axis], boxB[axis] + boxB[size]];
    const between = b0 > a1 ? (a1 + b0) / 2 : a0 > b1 ? (b1 + a0) / 2 : null;
    return [
      ...new Set([
        ...(between === null ? [] : [between]),
        (start[axis] + stop[axis]) / 2,
        Math.min(a0, b0) - stub,
        Math.max(a1, b1) + stub,
        a0 - stub,
        a1 + stub,
        b0 - stub,
        b1 + stub,
      ]),
    ];
  };
  const [across, down] = [places("x", "width"), places("y", "height")];
  let best: number[] = [];
  let least = Infinity;
  const attempt = (tracks: number[]) => {
    const cost = costOf(
      tidy(along(start, sideA, tracks, stop)),
      sideA,
      boxA,
      sideB,
      boxB,
      stub,
    );
    if (cost < least) [best, least] = [tracks, cost];
  };
  const more = (tracks: number[], left: number) => {
    if (!left) return attempt(tracks);
    const level = isLevel(sideA) === (tracks.length % 2 === 0);
    for (const place of level ? across : down) more([...tracks, place], left - 1);
  };
  for (const turns of [0, 1, 2, 3]) if (reaches(sideA, sideB, turns)) more([], turns);
  return { tracks: best, cost: least };
}

function costOf(
  points: Point[],
  sideA: Side,
  boxA: Box,
  sideB: Side,
  boxB: Box,
  stub: number,
): number {
  let cost = (points.length - 2) * 30;
  const [inA, inB] = [grown(boxA, -1), grown(boxB, -1)];
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1]!, points[i]!];
    cost += distance(p, q);
    if (crosses(p, q, inA)) cost += 1500;
    if (crosses(p, q, inB)) cost += 1500;
  }
  const leaves = (p: Point, q: Point, side: Side) => {
    const out = (q.x - p.x) * OUT[side].x + (q.y - p.y) * OUT[side].y;
    if (out <= 0) return 1000;
    return points.length > 2 && out < stub / 2 ? 200 : 0;
  };
  const last = points.length - 1;
  if (last < 1) return cost;
  cost += leaves(points[0]!, points[1]!, sideA);
  cost += leaves(points[last]!, points[last - 1]!, sideB);
  // Of two lines of the same length, the one that turns in the middle.
  return (
    cost +
    Math.abs(
      distance(points[0]!, points[1]!) - distance(points[last]!, points[last - 1]!),
    ) /
      50
  );
}

/** Whether a level or upright line goes through the inside of a box. */
const crosses = (p: Point, q: Point, box: Box): boolean =>
  box.width > 0 &&
  box.height > 0 &&
  Math.min(p.x, q.x) < box.x + box.width &&
  Math.max(p.x, q.x) > box.x &&
  Math.min(p.y, q.y) < box.y + box.height &&
  Math.max(p.y, q.y) > box.y;

/** Without points that aren't corners. */
function tidy(points: Point[]): Point[] {
  const kept: Point[] = [];
  for (const point of points) {
    if (kept.length && distance(kept.at(-1)!, point) < 0.01) continue;
    const [one, two] = [kept.at(-2), kept.at(-1)];
    if (
      one &&
      two &&
      ((Math.abs(one.x - two.x) < 0.01 && Math.abs(two.x - point.x) < 0.01) ||
        (Math.abs(one.y - two.y) < 0.01 && Math.abs(two.y - point.y) < 0.01))
    )
      kept.pop();
    kept.push(point);
  }
  return kept.length === 1 ? [...kept, { ...kept[0]! }] : kept;
}

/** The lines between corners, with the corners rounded. */
function rounded(points: Point[]): Piece[] {
  const pieces: Piece[] = [];
  let at = points[0]!;
  for (let i = 1; i < points.length - 1; i++) {
    const [before, corner, after] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const [one, two] = [distance(before, corner), distance(corner, after)];
    const radius = Math.min(CORNER, one / 2, two / 2);
    const [start, stop] = [
      mix(corner, before, radius / one),
      mix(corner, after, radius / two),
    ];
    pieces.push({ from: at, to: start });
    pieces.push({
      from: start,
      a: mix(start, corner, 0.5523),
      b: mix(stop, corner, 0.5523),
      to: stop,
    });
    at = stop;
  }
  pieces.push({ from: at, to: points.at(-1)! });
  return pieces;
}

/* ---------- Lengths ---------- */

const CUTS = 16;
export const lengthOf = (piece: Piece): number => {
  if (!isCurve(piece)) return distance(piece.from, piece.to);
  let sum = 0;
  let last = piece.from;
  for (let i = 1; i <= CUTS; i++) {
    const next = pointOn(piece, i / CUTS);
    sum += distance(last, next);
    last = next;
  }
  return sum;
};
export const lengthOfAll = (pieces: readonly Piece[]): number =>
  pieces.reduce((sum, piece) => sum + lengthOf(piece), 0);

/** How far along itself (0 to 1) a piece is `length` long. */
function timeAt(piece: Piece, length: number): number {
  const whole = lengthOf(piece);
  if (whole === 0) return 0;
  if (!isCurve(piece)) return Math.min(1, length / whole);
  let sum = 0;
  let last = piece.from;
  for (let i = 1; i <= CUTS; i++) {
    const next = pointOn(piece, i / CUTS);
    const step = distance(last, next);
    if (sum + step >= length)
      return (i - 1 + (step ? (length - sum) / step : 0)) / CUTS;
    sum += step;
    last = next;
  }
  return 1;
}

export function pointAt(pieces: readonly Piece[], length: number): Point {
  let left = length;
  for (const piece of pieces) {
    const own = lengthOf(piece);
    if (left <= own) return pointOn(piece, timeAt(piece, left));
    left -= own;
  }
  return pieces.at(-1)!.to;
}

/** The part of a line between two lengths along it. */
export function between(
  pieces: readonly Piece[],
  start: number,
  stop: number,
): Piece[] {
  const kept: Piece[] = [];
  let at = 0;
  for (const piece of pieces) {
    const own = lengthOf(piece);
    const [s, t] = [Math.max(0, start - at), Math.min(own, stop - at)];
    if (t > s && own > 0)
      kept.push(
        s === 0 && t === own ? piece : part(piece, timeAt(piece, s), timeAt(piece, t)),
      );
    at += own;
  }
  return kept;
}

/** How far along a line the place nearest to a point is. */
export function nearestLength(pieces: readonly Piece[], point: Point): number {
  const whole = lengthOfAll(pieces);
  let best = 0;
  let least = Infinity;
  for (let i = 0; i <= 200; i++) {
    const length = (whole * i) / 200;
    const away = distance(pointAt(pieces, length), point);
    if (away < least) [best, least] = [length, away];
  }
  return best;
}

export const boxOfPieces = (pieces: readonly Piece[]): Box =>
  boxOf(
    pieces.flatMap((piece) =>
      isCurve(piece)
        ? Array.from({ length: CUTS + 1 }, (_, i) => pointOn(piece, i / CUTS))
        : [piece.from, piece.to],
    ),
  ) ?? { x: 0, y: 0, width: 0, height: 0 };
