import type { Box, Point } from "../model";

/** A line on the sheet that shows what lines up. */
export interface Guide {
  /** An `x` guide is upright, at this x. */
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}

/** Without a shape to line up with, things land on every second dot or halfway. */
export const GRID = 10;
export const toGrid = (value: number) => Math.round(value / GRID) * GRID;

const other = { x: "y", y: "x" } as const;
const sizeAlong = { x: "width", y: "height" } as const;

/** The places of a box that can line up: its start, middle and end. */
const lines = (box: Box, axis: "x" | "y") => {
  const [start, size] = [box[axis], box[sizeAlong[axis]]];
  return [start, start + size / 2, start + size];
};

/** How far to move so that one of `places` lands on one of the lines of the others. */
function nearest(
  places: readonly number[],
  others: readonly Box[],
  axis: "x" | "y",
  most: number,
) {
  let by: number | null = null;
  for (const box of others)
    for (const line of lines(box, axis))
      for (const place of places) {
        const off = line - place;
        if (Math.abs(off) <= most && (by === null || Math.abs(off) < Math.abs(by)))
          by = off;
      }
  return by;
}

/** The guides for where a box is now. */
function guidesOf(box: Box, others: readonly Box[], axis: "x" | "y"): Guide[] {
  const guides = new Map<number, Guide>();
  const cross = other[axis];
  for (const place of lines(box, axis))
    for (const one of others) {
      if (!lines(one, axis).some((line) => Math.abs(line - place) < 0.05)) continue;
      const key = Math.round(place * 10);
      const known = guides.get(key);
      const starts = [box[cross], one[cross], ...(known ? [known.from] : [])];
      const ends = [
        box[cross] + box[sizeAlong[cross]],
        one[cross] + one[sizeAlong[cross]],
        ...(known ? [known.to] : []),
      ];
      guides.set(key, {
        axis,
        at: place,
        from: Math.min(...starts),
        to: Math.max(...ends),
      });
    }
  return [...guides.values()];
}

/** Where a box that is moved by `by` ends up: lined up with other shapes, else on the grid. */
export function snapped(
  box: Box,
  by: Point,
  others: readonly Box[],
  most: number,
): { by: Point; guides: Guide[] } {
  const to = { ...box, x: box.x + by.x, y: box.y + by.y };
  const along = (axis: "x" | "y") => {
    // A move straight to the side doesn't jump up or down.
    if (!by[axis]) return 0;
    const off = nearest(lines(to, axis), others, axis, most);
    return by[axis] + (off ?? toGrid(to[axis]) - to[axis]);
  };
  const next = { x: along("x"), y: along("y") };
  const end = { ...box, x: box.x + next.x, y: box.y + next.y };
  return {
    by: next,
    guides: [...guidesOf(end, others, "x"), ...guidesOf(end, others, "y")],
  };
}

/** Where a point lands, such as the corner of a shape that is stretched. */
export function snappedPoint(
  point: Point,
  others: readonly Box[],
  most: number,
): { point: Point; guides: Guide[] } {
  const along = (axis: "x" | "y") => {
    const off = nearest([point[axis]], others, axis, most);
    return off === null ? toGrid(point[axis]) : point[axis] + off;
  };
  const next = { x: along("x"), y: along("y") };
  const box = { ...next, width: 0, height: 0 };
  return {
    point: next,
    guides: [...guidesOf(box, others, "x"), ...guidesOf(box, others, "y")],
  };
}
