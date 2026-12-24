import { describe, expect, it } from "vitest";
import { newArrow, newShape, type Arrow, type Box, type Shape } from "./model";
import { between, lengthOfAll, nearestLength, pointAt, routed } from "./route";
import { onSide } from "./shapes";

const box = (
  x: number,
  y: number,
  more: Partial<Box> = {},
  kind: Shape["kind"] = "rectangle",
) => newShape(kind, { x, y, width: 100, height: 50, ...more });
const route = (arrow: Arrow, ...shapes: Shape[]) =>
  routed(arrow, new Map(shapes.map((shape) => [shape.id, shape])));

describe("lines with corners", () => {
  it("goes straight between shapes above each other", () => {
    const [a, b] = [box(0, 0), box(0, 200)];
    const { pieces, sides } = route(newArrow({ shape: a.id }, { shape: b.id }), a, b);
    expect(sides).toEqual(["bottom", "top"]);
    expect(pieces).toEqual([{ from: { x: 50, y: 50 }, to: { x: 50, y: 200 } }]);
  });

  it("goes straight between shapes that are nearly above each other", () => {
    const [a, b] = [box(0, 0), box(-50, 200, { width: 208 })];
    const { pieces } = route(newArrow({ shape: a.id }, { shape: b.id }), a, b);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]!.to.x).toBeCloseTo(50);
  });

  it("turns half way", () => {
    const [a, b] = [box(0, 0), box(200, 80)];
    const { corners, sides } = route(newArrow({ shape: a.id }, { shape: b.id }), a, b);
    expect(sides).toEqual(["right", "left"]);
    expect(corners).toEqual([
      { x: 150, y: 25 },
      { x: 150, y: 105 },
    ]);
  });

  it("goes around when its sides look away", () => {
    const [a, b] = [box(0, 0), box(300, 0)];
    const arrow = newArrow(
      { shape: a.id, side: "bottom" },
      { shape: b.id, side: "bottom" },
    );
    expect(route(arrow, a, b).corners).toEqual([
      { x: 50, y: 70 },
      { x: 350, y: 70 },
    ]);
    const back = newArrow(
      { shape: a.id, side: "left" },
      { shape: b.id, side: "right" },
    );
    for (const piece of route(back, a, b).pieces)
      for (const { x, y } of [piece.from, piece.to]) {
        expect(x > 1 && x < 99 && y > 1 && y < 49).toBe(false);
        expect(x > 301 && x < 399 && y > 1 && y < 49).toBe(false);
      }
  });

  it("keeps the corners someone dragged when a shape moves", () => {
    const [a, b] = [box(0, 0), box(200, 200)];
    const arrow = newArrow(
      { shape: a.id, side: "bottom" },
      { shape: b.id, side: "top" },
      { tracks: [90] },
    );
    expect(route(arrow, a, b).corners).toEqual([
      { x: 50, y: 90 },
      { x: 250, y: 90 },
    ]);
    const moved = { ...b, x: 300 };
    expect(route(arrow, a, moved).corners[1]).toEqual({ x: 350, y: 90 });
  });

  it("comes back to its own shape", () => {
    const a = box(0, 0);
    const { corners } = route(newArrow({ shape: a.id }, { shape: a.id }), a);
    expect(corners).toEqual([
      { x: 120, y: 25 },
      { x: 120, y: -20 },
      { x: 50, y: -20 },
    ]);
  });
});

it("points a straight line at the middle of a shape", () => {
  const [a, b] = [box(0, 0, { width: 50 }), box(100, 100, { width: 50 }, "ellipse")];
  const { pieces } = route(
    newArrow({ shape: a.id }, { shape: b.id }, { route: "straight" }),
    a,
    b,
  );
  expect(pieces[0]!.from).toEqual({ x: 50, y: 50 });
  expect(pieces[0]!.to.x).toBeCloseTo(125 - 25 * Math.SQRT1_2, 0);
});

it("finds the edge of a shape that isn't a box", () => {
  const triangle = box(0, 0, { height: 100 }, "triangle");
  expect(onSide(triangle, "left").x).toBeCloseTo(25);
  expect(onSide(triangle, "right").x).toBeCloseTo(75);
  const diamond = box(0, 0, { height: 100 }, "diamond");
  expect(onSide(diamond, "top", 0.25)).toEqual({ x: 25, y: 25 });
});

it("measures along a line", () => {
  const pieces = [
    { from: { x: 0, y: 0 }, to: { x: 30, y: 0 } },
    { from: { x: 30, y: 0 }, to: { x: 30, y: 40 } },
  ];
  expect(lengthOfAll(pieces)).toBe(70);
  expect(pointAt(pieces, 50)).toEqual({ x: 30, y: 20 });
  expect(nearestLength(pieces, { x: 32, y: 20 })).toBeCloseTo(50, 0);
  expect(between(pieces, 10, 40)).toEqual([
    { from: { x: 10, y: 0 }, to: { x: 30, y: 0 } },
    { from: { x: 30, y: 0 }, to: { x: 30, y: 10 } },
  ]);
});
