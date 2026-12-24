// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  isArrow,
  newArrow,
  newShape,
  type Arrow,
  type Box,
  type Drawing,
  type Shape,
} from "../model";
import { studyDesign } from "../samples";
import {
  added,
  aligned,
  copied,
  extended,
  grouped,
  isGroup,
  isMessage,
  keptLevels,
  later,
  moved,
  ordered,
  removed,
  resized,
  spread,
  turnedShapes,
  ungrouped,
  unitOf,
  withInside,
} from "./arrange";
import { placed, read, written } from "./clipboard";
import { itemAt, itemsIn, shapeAt } from "./hit";
import { snapped } from "./snap";

const box = (
  x: number,
  y: number,
  kind: Shape["kind"] = "rectangle",
  size?: Partial<Box>,
) => newShape(kind, { x, y, width: 100, height: 50, ...size });
const ids = (...items: { id: string }[]) => new Set(items.map(({ id }) => id));
const of = <T extends Shape | Arrow>(drawing: Drawing, item: T) =>
  drawing.items.find(({ id }) => id === item.id) as T;

describe("turning", () => {
  const turn = (item: Shape, by: 90 | 270 = 90, ...more: Arrow[]) =>
    turnedShapes({ items: [item, ...more] }, ids(item), by);

  it("goes around the middle, and back", () => {
    const shape = box(0, 0, "triangle");
    const once = turn(shape);
    expect(of(once, shape)).toMatchObject({ x: 25, y: -25, width: 50, height: 100 });
    expect(of(once, shape).turn).toBe(90);
    expect(turnedShapes(once, ids(shape), 270).items).toEqual([shape]);
    let all: Drawing = { items: [shape] };
    for (let i = 0; i < 4; i++) all = turnedShapes(all, ids(shape), 90);
    expect(all.items).toEqual([shape]);
  });

  it("takes the ends of arrows along", () => {
    const shape = box(0, 0, "triangle");
    const to = { x: 300, y: 0 };
    const arrow = newArrow({ shape: shape.id, side: "right", at: 0.2 }, to);
    expect(of(turn(shape, 90, arrow), arrow).from).toEqual({
      shape: shape.id,
      side: "bottom",
      at: 0.8,
    });
    expect(of(turn(shape, 270, arrow), arrow).from).toEqual({
      shape: shape.id,
      side: "top",
      at: 0.2,
    });
  });

  it("only lays a bar down, and leaves an actor standing", () => {
    const [bar, actor] = [box(0, 0, "bar"), box(0, 0, "actor")];
    expect(of(turn(bar), bar)).toMatchObject({ width: 50, height: 100 });
    expect(of(turn(bar), bar).turn).toBeUndefined();
    expect(turn(actor).items).toEqual([actor]);
  });
});

describe("moving", () => {
  it("takes along what an arrow passes, once both its shapes move", () => {
    const [a, b] = [box(0, 0), box(200, 200)];
    const arrow = newArrow(
      { shape: a.id, side: "bottom" },
      { shape: b.id, side: "top" },
      { tracks: [120] },
    );
    const drawing = { items: [a, b, arrow] };
    expect(of(moved(drawing, ids(a), { x: 10, y: 20 }), arrow).tracks).toEqual([120]);
    expect(of(moved(drawing, ids(a, b), { x: 10, y: 20 }), arrow).tracks).toEqual([
      140,
    ]);
  });

  it("keeps messages where they are when a lifeline gets longer", () => {
    const [a, b] = [box(0, 0, "lifeline"), box(200, 0, "lifeline")].map((one) => ({
      ...one,
      height: 200,
    }));
    const arrow = newArrow(
      { shape: a!.id, side: "right", at: 0.5 },
      { shape: b!.id, side: "left", at: 0.5 },
    );
    const before = { items: [a!, b!, arrow] };
    const after = { items: [{ ...a!, height: 400 }, b!, arrow] };
    const now = of(keptLevels(before, after), arrow);
    expect([now.from, now.to]).toMatchObject([{ at: 0.25 }, { at: 0.5 }]);
  });

  it("takes along what lies in a frame", () => {
    const frame = box(0, 0, "frame", { width: 300, height: 300 });
    const [inside, half] = [box(20, 20), box(250, 20)];
    const drawing = { items: [frame, inside, half] };
    expect(withInside(drawing, ids(frame))).toEqual(ids(frame, inside));
    expect(withInside(drawing, ids(half))).toEqual(ids(half));
  });

  it("moves the free end of an arrow only with the arrow", () => {
    const a = box(0, 0);
    const arrow = newArrow({ shape: a.id }, { x: 300, y: 0 });
    const drawing = { items: [a, arrow] };
    expect(of(moved(drawing, ids(a), { x: 5, y: 5 }), arrow).to).toEqual({
      x: 300,
      y: 0,
    });
    expect(of(moved(drawing, ids(a, arrow), { x: 5, y: 5 }), arrow).to).toEqual({
      x: 305,
      y: 5,
    });
  });

  it("lines up with other shapes, else with the grid", () => {
    const one = { x: 0, y: 0, width: 100, height: 50 };
    const other = { x: 203, y: 300, width: 60, height: 50 };
    const near = snapped(one, { x: 180, y: 97 }, [other], 6);
    expect(near.by).toEqual({ x: 183, y: 100 });
    expect(near.guides).toEqual([{ axis: "x", at: 233, from: 100, to: 350 }]);
    expect(snapped(one, { x: 0, y: 14 }, [], 6).by).toEqual({ x: 0, y: 10 });
  });
});

describe("arranging", () => {
  const three = [
    box(0, 0),
    box(130, 40),
    box(400, 90, "rectangle", { width: 60 }),
  ] as const;
  const drawing = { items: three };

  it("aligns and spreads", () => {
    const right = aligned(drawing, ids(...three), "right");
    expect(three.map((one) => of(right, one).x)).toEqual([360, 360, 400]);
    const even = spread(drawing, ids(...three), "x");
    expect(three.map((one) => of(even, one).x)).toEqual([0, 200, 400]);
  });

  it("moves a group as one", () => {
    const [a, b, c] = three;
    const tied = grouped(drawing, ids(a, b));
    expect(isGroup(tied, ids(a, b))).toBe(true);
    const top = aligned(tied, ids(a, b, c), "bottom");
    expect(three.map((one) => of(top, one).y)).toEqual([50, 90, 90]);
    expect(ungrouped(tied, ids(a, b))).toEqual(drawing);
  });

  it("opens groups one level at a time", () => {
    const [a, b, c] = three;
    const inner = grouped(drawing, ids(a, b));
    const outer = grouped(inner, ids(a, b, c));
    const first = unitOf(outer, a.id, null);
    expect(new Set(first.ids)).toEqual(ids(a, b, c));
    const second = unitOf(outer, a.id, first.group);
    expect(new Set(second.ids)).toEqual(ids(a, b));
    expect(unitOf(outer, a.id, second.group)).toEqual({ ids: [a.id], group: null });
  });

  it("orders", () => {
    const [a, b, c] = three;
    const order = (next: Drawing) =>
      next.items.map(({ id }) => three.findIndex((one) => one.id === id));
    expect(order(ordered(drawing, ids(a), "front"))).toEqual([1, 2, 0]);
    expect(order(ordered(drawing, ids(c), "back"))).toEqual([2, 0, 1]);
    expect(order(ordered(drawing, ids(a, b), "forward"))).toEqual([2, 0, 1]);
    expect(order(ordered(drawing, ids(b, c), "backward"))).toEqual([1, 2, 0]);
  });

  it("keeps a shape as large as its text needs", () => {
    const shape = newShape(
      "rectangle",
      { x: 0, y: 0, width: 200, height: 60 },
      { text: [{ text: "Recall and transfer after one day" }] },
    );
    const small = resized({ items: [shape] }, ids(shape), shape, {
      ...shape,
      width: 80,
      height: 10,
    });
    expect(of(small, shape).width).toBe(80);
    expect(of(small, shape).height).toBeGreaterThan(80);
  });
});

describe("adding and removing", () => {
  it("removes arrows with their shape", () => {
    const drawing = studyDesign();
    const consent = drawing.items[1]!;
    const left = removed(drawing, ids(consent));
    expect(left.items.filter(isArrow)).toHaveLength(3);
  });

  it("puts a frame behind the rest", () => {
    const [a, frame] = [box(0, 0), box(0, 0, "frame")];
    expect(added({ items: [a] }, frame).items).toEqual([frame, a]);
  });

  it("copies with ids of their own, and lets go of what isn't copied", () => {
    const [a, b] = [box(0, 0), box(300, 0)];
    const arrow = newArrow({ shape: a.id }, { shape: b.id });
    const drawing = { items: [a, b, arrow] };
    const [two, , line] = copied(drawing.items) as [Shape, Shape, Arrow];
    expect(two.id).not.toBe(a.id);
    expect(line.from).toEqual({ shape: two.id });
    const { html, text } = written(drawing, ids(a, arrow));
    expect(text).toBe("");
    const pasted = placed(read(html, text), { by: 20 }) as [Shape, Arrow];
    expect(pasted[0]).toMatchObject({ x: 20, y: 20 });
    expect(pasted[1].from).toEqual({ shape: pasted[0].id });
    expect(pasted[1].to).toEqual({ x: 320, y: 45 });
  });

  it("adds a shape beside another, past what is there", () => {
    const [a, b] = [box(0, 0), box(160, 0)];
    const { drawing, shape } = extended({ items: [a, b] }, a, "right");
    expect(shape).toMatchObject({ x: 160, y: 80, kind: "rectangle" });
    expect(drawing.items.filter(isArrow)).toHaveLength(1);
  });
});

describe("what is under the pointer", () => {
  it("is what you see there", () => {
    const back = box(0, 0);
    const ring = {
      ...box(-20, -20, "ellipse", { width: 140, height: 90 }),
      color: { fill: null, line: "#000000" },
    };
    const drawing = { items: [back, ring] };
    expect(itemAt(drawing, { x: 50, y: 25 }, 4)).toBe(back);
    expect(itemAt(drawing, { x: 50, y: -19 }, 4)).toBe(ring);
    expect(itemAt({ items: [ring] }, { x: 50, y: 25 }, 4)).toBe(ring);
    // Outside the ellipse, though inside its box.
    expect(itemAt({ items: [ring] }, { x: -18, y: -18 }, 2)).toBeNull();
  });

  it("is the sheet inside a frame", () => {
    const frame = box(0, 0, "frame", { width: 300, height: 300 });
    const drawing = { items: [frame] };
    expect(itemAt(drawing, { x: 150, y: 150 }, 4)).toBeNull();
    expect(itemAt(drawing, { x: 1, y: 150 }, 4)).toBe(frame);
    expect(shapeAt(drawing, { x: 150, y: 150 }, 10)).toBeNull();
    expect(itemsIn(drawing, { x: 10, y: 10, width: 50, height: 50 })).toEqual([]);
  });
});

describe("a message between lifelines", () => {
  const [a, b] = [0, 300].map((x) => box(x, 0, "lifeline", { height: 200 }));
  const message = {
    ...newArrow(
      { shape: a!.id, side: "right", at: 0.5 },
      { shape: b!.id, side: "left", at: 0.6 },
    ),
  };
  const drawing: Drawing = { items: [a!, b!, message] };
  const shapes = new Map([a!, b!].map((shape) => [shape.id, shape]));

  it("is one when both ends are on a line", () => {
    expect(isMessage(message, shapes)).toBe(true);
    const toBox = { ...message, to: { shape: b!.id, side: "top" as const } };
    expect(isMessage(toBox, shapes)).toBe(false);
  });

  it("moves up and down with both ends, as far as the lines go", () => {
    const places = (by: number) => {
      const { from, to } = later(drawing, message, by);
      return [from, to].map((end) => Math.round(("at" in end ? end.at! : 0) * 200));
    };
    expect(places(20)).toEqual([120, 140]);
    expect(places(500)).toEqual([180, 200]);
    expect(places(-500)).toEqual([40, 60]);
  });
});
