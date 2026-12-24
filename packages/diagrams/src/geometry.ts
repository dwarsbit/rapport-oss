import type { Box, Point, Side, Turn } from "./model";

/** A path as pictures, PDFs and canvases all draw it: to a point, a line, a curve, or closed. */
export type Step =
  | readonly ["M" | "L", number, number]
  | readonly ["C", number, number, number, number, number, number]
  | readonly ["Z"];
export type Path = readonly Step[];

const trim = (value: number) => Math.round(value * 100) / 100;

/** The path as SVG writes it. */
export const pathData = (path: Path): string =>
  path
    .map(([name, ...numbers]) => name + (numbers as number[]).map(trim).join(" "))
    .join("");

export const mix = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const middle = ({ x, y, width, height }: Box): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});
export const grown = ({ x, y, width, height }: Box, by: number): Box => ({
  x: x - by,
  y: y - by,
  width: width + 2 * by,
  height: height + 2 * by,
});
export const holds = (box: Box, { x, y }: Point): boolean =>
  x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
export const holdsBox = (box: Box, inner: Box): boolean =>
  holds(box, inner) &&
  holds(box, { x: inner.x + inner.width, y: inner.y + inner.height });
export const touches = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

export function boxOf(points: Iterable<Point>): Box | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return left === Infinity
    ? null
    : { x: left, y: top, width: right - left, height: bottom - top };
}

export const boxAround = (boxes: Iterable<Box>): Box | null =>
  boxOf(
    [...boxes].flatMap(({ x, y, width, height }) => [
      { x, y },
      { x: x + width, y: y + height },
    ]),
  );

/** Away from a side of a shape. */
export const OUT: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};
export const isLevel = (side: Side) => side === "left" || side === "right";

/** A path in pieces: from a point by a line, or by a curve with two handles. */
export type Piece =
  { from: Point; to: Point } | { from: Point; a: Point; b: Point; to: Point };

export const isCurve = (piece: Piece): piece is Extract<Piece, { a: Point }> =>
  "a" in piece;

export function pointOn(piece: Piece, t: number): Point {
  if (!isCurve(piece)) return mix(piece.from, piece.to, t);
  const { from, a, b, to } = piece;
  const s = 1 - t;
  const by = (name: "x" | "y") =>
    s * s * s * from[name] +
    3 * s * s * t * a[name] +
    3 * s * t * t * b[name] +
    t * t * t * to[name];
  return { x: by("x"), y: by("y") };
}

/** The part of a piece from `s` to `t`. */
export function part(piece: Piece, s: number, t: number): Piece {
  if (!isCurve(piece)) return { from: pointOn(piece, s), to: pointOn(piece, t) };
  const before = (curve: Extract<Piece, { a: Point }>, at: number) => {
    const ab = mix(curve.from, curve.a, at);
    const bc = mix(curve.a, curve.b, at);
    const cd = mix(curve.b, curve.to, at);
    const [abc, bcd] = [mix(ab, bc, at), mix(bc, cd, at)];
    const on = mix(abc, bcd, at);
    return [
      { from: curve.from, a: ab, b: abc, to: on },
      { from: on, a: bcd, b: cd, to: curve.to },
    ] as const;
  };
  const [first] = before(piece, t);
  return t === 0 ? first : before(first, s / t)[1];
}

const CUTS = 24;

/** Points along pieces, close enough together to stand for them. */
export function pointsOn(pieces: readonly Piece[]): Point[] {
  const first = pieces[0];
  if (!first) return [];
  return [
    first.from,
    ...pieces.flatMap((piece) =>
      isCurve(piece)
        ? Array.from({ length: CUTS }, (_, i) => pointOn(piece, (i + 1) / CUTS))
        : [piece.to],
    ),
  ];
}

export const pathOf = (pieces: readonly Piece[]): Path => {
  const steps: Step[] = [];
  let at: Point | null = null;
  for (const piece of pieces) {
    if (!at || distance(at, piece.from) > 0.001)
      steps.push(["M", piece.from.x, piece.from.y]);
    steps.push(
      isCurve(piece)
        ? ["C", piece.a.x, piece.a.y, piece.b.x, piece.b.y, piece.to.x, piece.to.y]
        : ["L", piece.to.x, piece.to.y],
    );
    at = piece.to;
  }
  return steps;
};

export const polygon = (points: readonly (readonly [number, number])[]): Path => [
  ...points.map(([x, y], i): Step => [i ? "L" : "M", x, y]),
  ["Z"],
];

/** A point turned around another, clockwise. */
export function turned({ x, y }: Point, around: Point, turn: Turn): Point {
  const [dx, dy] = [x - around.x, y - around.y];
  const [tx, ty] = turn === 90 ? [-dy, dx] : turn === 180 ? [-dx, -dy] : [dy, -dx];
  return { x: around.x + tx, y: around.y + ty };
}
export const turnedPath = (path: Path, around: Point, turn: Turn): Path =>
  path.map((step): Step => {
    if (step[0] === "Z") return step;
    const numbers = step.slice(1) as number[];
    const next = numbers.flatMap((x, i) => {
      if (i % 2) return [];
      const point = turned({ x, y: numbers[i + 1]! }, around, turn);
      return [point.x, point.y];
    });
    return [step[0], ...next] as unknown as Step;
  });
/** A box turned around a point. */
export function turnedBox(box: Box, around: Point, turn: Turn): Box {
  const { x, y } = turned(middle(box), around, turn);
  const [width, height] =
    turn === 180 ? [box.width, box.height] : [box.height, box.width];
  return { x: x - width / 2, y: y - height / 2, width, height };
}

/** Where a path goes, as straight parts between points. */
export function outlineOf(path: Path): Point[] {
  const points: Point[] = [];
  let at: Point = { x: 0, y: 0 };
  for (const step of path) {
    if (step[0] === "Z") {
      if (points[0]) points.push(points[0]);
    } else if (step[0] === "C") {
      const [, ax, ay, bx, by, x, y] = step;
      const piece = {
        from: at,
        a: { x: ax, y: ay },
        b: { x: bx, y: by },
        to: { x, y },
      };
      points.push(...pointsOn([piece]).slice(1));
      at = piece.to;
    } else {
      at = { x: step[1], y: step[2] };
      points.push(at);
    }
  }
  return points;
}

/** Where the line from `from` to `to` crosses an outline: the crossing nearest to `to`. */
export function crossing(
  outline: readonly Point[],
  from: Point,
  to: Point,
): Point | null {
  let best: number | null = null;
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  for (let i = 1; i < outline.length; i++) {
    const [a, b] = [outline[i - 1]!, outline[i]!];
    const [ex, ey] = [b.x - a.x, b.y - a.y];
    const cross = dx * ey - dy * ex;
    if (Math.abs(cross) < 1e-9) continue;
    const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / cross;
    const u = ((a.x - from.x) * dy - (a.y - from.y) * dx) / cross;
    if (t < 0 || t > 1 || u < -1e-6 || u > 1 + 1e-6) continue;
    if (best === null || t > best) best = t;
  }
  return best === null ? null : mix(from, to, best);
}

/** How far a point is from a line between two others. */
export function distanceTo(p: Point, a: Point, b: Point): number {
  const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (!length) return distance(p, a);
  const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length;
  return distance(p, mix(a, b, Math.min(1, Math.max(0, t))));
}
