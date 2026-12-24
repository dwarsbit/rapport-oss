import { describe, expect, it } from "vitest";
import { grown, holdsBox, middle, touches } from "../geometry";
import { cellAt, linesOf } from "../grid";
import {
  hasGrid,
  holdsItems,
  isArrow,
  isShape,
  newArrow,
  newShape,
  onShape,
  textsOf,
  type Arrow,
  type Drawing,
  type OnShape,
  type Shape,
} from "../model";
import { studyDesign } from "../samples";
import { boundsOf, drawnArrow, shapesOf } from "../scene";
import { TEMPLATES } from "../templates";
import { inTheWay } from "./arrows";
import { mayTidy, tidied, type Way } from "./index";
import { large, screening, shaken, tree } from "./samples";

const shapesIn = ({ items }: Drawing) => items.filter(isShape);
const joining = ({ items }: Drawing) =>
  items.filter(
    (item): item is Arrow & { from: OnShape; to: OnShape } =>
      isArrow(item) && onShape(item.from) && onShape(item.to),
  );
const find = (drawing: Drawing, text: string) =>
  shapesIn(drawing).find((shape) => shape.text.some((run) => run.text.includes(text)))!;

function expectClear(drawing: Drawing) {
  const map = shapesOf(drawing);
  const loose = shapesIn(drawing).filter((shape) => !holdsItems(shape));
  loose.forEach((one, i) => {
    for (const other of loose.slice(i + 1))
      expect(touches(boundsOf(one, map), boundsOf(other, map))).toBe(false);
  });
  for (const arrow of joining(drawing)) {
    if (map.get(arrow.from.shape)!.kind === "lifeline") continue;
    expect(inTheWay(arrow, map)).toBe(false);
    if (!arrow.text.length) continue;
    const { label } = drawnArrow(arrow, map);
    for (const shape of loose) expect(touches(grown(label, -4), shape)).toBe(false);
  }
}
/** The same items in the same order, with the same words and looks. */
function expectKept(before: Drawing, after: Drawing) {
  expect(after.items.map(({ id }) => id)).toEqual(before.items.map(({ id }) => id));
  after.items.forEach((item, i) => {
    const old = before.items[i]!;
    expect(textsOf(item)).toEqual(textsOf(old));
    expect(item.color).toEqual(old.color);
    expect(item.groups).toEqual(old.groups);
    if (isArrow(item) && isArrow(old)) {
      expect(item.route).toBe(old.route);
      const ends = ({ from, to }: Arrow) =>
        [from, to].map((end) => (onShape(end) ? [end.shape, end.row] : null));
      expect(ends(item)).toEqual(ends(old));
    }
  });
}

const templates: [string, Drawing][] = TEMPLATES.flatMap(({ id, versions, draw }) =>
  (versions?.options ?? [id]).map((_, version): [string, Drawing] => [
    `${id} ${version + 1}`,
    draw(version),
  ]),
);
const charts: [string, Drawing][] = [
  ["a flow chart", screening()],
  ["a tree", tree()],
  ["a study design", studyDesign()],
  ...templates,
];

describe.each(charts)("%s", (_, drawing) => {
  it.each([null, "down", "right", "up", "left"] as (Way | null)[])(
    "comes out clean, the way %s",
    (wish) => {
      const messy = shaken(drawing);
      const { drawing: tidy, way } = tidied(messy, null, wish);
      expectKept(messy, tidy);
      expectClear(tidy);
      if (wish && way) expect(way).toBe(wish);
      // A second click does nothing.
      expect(tidied(tidy, null, wish).drawing).toBe(tidy);
    },
  );
});

describe("a chart", () => {
  it("goes the way most of its arrows go", () => {
    expect(tidied(screening()).way).toBe("down");
    const right = tidied(screening(), null, "right").drawing;
    expect(tidied(right).way).toBe("right");
  });

  it("puts what follows on something after it", () => {
    const { drawing } = tidied(screening());
    const map = shapesOf(drawing);
    const back = joining(drawing).filter(
      ({ from, to }) => map.get(from.shape)!.y >= map.get(to.shape)!.y,
    );
    // Only the arrow that goes back to an earlier step.
    expect(back).toHaveLength(1);
    expect(back[0]!.text).toEqual([{ text: "No" }]);
  });

  it("keeps what stands beside a step beside it", () => {
    const { drawing } = tidied(shaken(studyDesign()));
    const [consent, out] = [find(drawing, "Consent"), find(drawing, "Left out")];
    expect(middle(out).y).toBeCloseTo(middle(consent).y, 0);
    expect(out.x).toBeGreaterThan(consent.x + consent.width);
  });

  it("takes a chart of a hundred shapes without a long wait", () => {
    const drawing = large(100);
    const start = performance.now();
    const { drawing: tidy } = tidied(drawing);
    // A second or less, with room for a busy computer.
    expect(performance.now() - start).toBeLessThan(5000);
    expectClear(tidy);
  });
});

const box = (x: number, y: number, text: string, style: Partial<Shape> = {}) =>
  newShape("rounded", { x, y, width: 120, height: 50 }, { text: [{ text }], ...style });
const to = (one: Shape, two: Shape, style: Partial<Arrow> = {}) =>
  newArrow({ shape: one.id }, { shape: two.id }, style);

describe("what is tidied", () => {
  it("needs an arrow between two shapes", () => {
    const [a, b] = [box(0, 0, "A"), box(30, 90, "B")];
    expect(mayTidy({ items: [a, b] })).toBe(false);
    expect(mayTidy({ items: [a, b, to(a, a)] })).toBe(false);
    expect(mayTidy({ items: [a, b, to(a, b)] })).toBe(true);
    expect(mayTidy({ items: [a, b, to(a, b)] }, new Set([a.id]))).toBe(false);
  });

  it("is only what is selected", () => {
    const [a, b, c] = [box(0, 0, "A"), box(40, 100, "B"), box(300, 20, "C")];
    const drawing = { items: [a, b, c, to(a, b), to(b, c)] };
    const { drawing: tidy } = tidied(drawing, new Set([a.id, b.id]));
    expect(find(tidy, "C")).toBe(c);
    expect(middle(find(tidy, "A")).x).toBeCloseTo(middle(find(tidy, "B")).x);
    expectClear(tidy);
  });

  it("moves a group as one", () => {
    const one = box(300, 20, "One", { groups: ["g"] });
    const two = box(430, 30, "Two", { groups: ["g"] });
    const [a, b] = [box(0, 0, "A"), box(40, 160, "B")];
    const inner = to(one, two, { groups: ["g"], route: "straight" });
    const drawing = { items: [a, one, two, b, inner, to(a, one), to(one, b)] };
    const { drawing: tidy } = tidied(drawing);
    const [p, q] = [find(tidy, "One"), find(tidy, "Two")];
    expect([q.x - p.x, q.y - p.y]).toEqual([130, 10]);
    expect(tidy.items[4]).toEqual(inner);
    expectClear(tidy);
  });

  it("is what is in a group, when that is what someone opened", () => {
    const [a, b] = [
      box(0, 0, "A", { groups: ["g"] }),
      box(40, 100, "B", { groups: ["g"] }),
    ];
    const drawing = { items: [a, b, to(a, b)] };
    const { drawing: tidy } = tidied(drawing, new Set([a.id, b.id]));
    expect(middle(find(tidy, "A")).x).toBeCloseTo(middle(find(tidy, "B")).x);
  });

  it("makes a frame as large as what is in it", () => {
    const frame = newShape("frame", { x: 0, y: 0, width: 300, height: 260 });
    const [a, b, c] = [box(20, 40, "A"), box(60, 100, "B"), box(150, 180, "C")];
    const out = box(500, 60, "Out");
    const drawing = { items: [frame, a, b, c, out, to(a, b), to(b, c), to(c, out)] };
    const { drawing: tidy } = tidied(drawing);
    const holder = shapesIn(tidy)[0]!;
    for (const name of ["A", "B", "C"])
      expect(holdsBox(holder, find(tidy, name))).toBe(true);
    expect(touches(holder, find(tidy, "Out"))).toBe(false);
    expectClear(tidy);
  });

  it("makes a frame larger when only what is in it was selected", () => {
    const frame = newShape("frame", { x: 0, y: 0, width: 160, height: 140 });
    const [a, b] = [box(20, 20, "A"), box(30, 80, "B")];
    const drawing = { items: [frame, a, b, to(a, b)] };
    const { drawing: tidy } = tidied(drawing, new Set([a.id, b.id]));
    expect(holdsBox(shapesIn(tidy)[0]!, find(tidy, "B"))).toBe(true);
    expectClear(tidy);
  });

  it("keeps everything in its lane", () => {
    const lanes = TEMPLATES.find(({ id }) => id === "lanes")!.draw(0);
    const laneOf = (drawing: Drawing, id: string) => {
      const sheet = shapesIn(drawing).find((shape) => shape.kind === "lanes")!;
      return hasGrid(sheet)
        ? cellAt(sheet, middle(shapesOf(drawing).get(id)!))?.row
        : 0;
    };
    // Also when only some of it is selected.
    const some = new Set(
      shapesIn(lanes)
        .slice(2, 4)
        .map(({ id }) => id),
    );
    for (const chosen of [null, some]) {
      const { drawing: tidy, way } = tidied(lanes, chosen);
      expect(way).toBe(null);
      for (const { id, kind } of shapesIn(lanes))
        if (kind !== "lanes") expect(laneOf(tidy, id)).toBe(laneOf(lanes, id));
      const sheet = shapesIn(tidy).find(hasGrid)!;
      expect(linesOf(sheet).down).toHaveLength(4);
    }
  });

  it("makes the messages of a sequence level", () => {
    const sequence = TEMPLATES.find(({ id }) => id === "sequence-diagram")!.draw(0);
    const { drawing: tidy } = tidied(shaken(sequence));
    const map = shapesOf(tidy);
    const heights = joining(tidy).map((arrow) => {
      const { pieces } = drawnArrow(arrow, map);
      expect(pieces[0]!.from.y).toBeCloseTo(pieces.at(-1)!.to.y);
      return pieces[0]!.from.y;
    });
    expect(heights).toEqual([...heights].sort((a, b) => a - b));
  });

  it("takes an arrow to the empty sheet along", () => {
    const [a, b] = [box(0, 0, "A"), box(140, 100, "B")];
    const note = newArrow({ shape: b.id }, { x: 400, y: 125 });
    const { drawing: tidy } = tidied({ items: [a, b, to(a, b), note] });
    const [end, now] = [(tidy.items[3] as Arrow).to, find(tidy, "B")];
    expect(end).toEqual({ x: 400 + now.x - b.x, y: 125 + now.y - b.y });
  });

  it("leads an arrow around a shape in its way", () => {
    const [a, wall, b] = [box(0, 0, "A"), box(0, 150, "Wall"), box(0, 300, "B")];
    const drawing = { items: [a, wall, b, to(a, wall), to(wall, b), to(a, b)] };
    expect(inTheWay(joining(drawing)[2]!, shapesOf(drawing))).toBe(true);
    for (const route of ["corners", "straight", "curved"] as const) {
      const items = drawing.items.map((item) =>
        isArrow(item) ? { ...item, route } : item,
      );
      expectClear(tidied({ items }).drawing);
    }
  });

  it("puts heads that differ beside each other", () => {
    const [whole, one, two] = [
      box(100, 0, "Whole"),
      box(0, 200, "1"),
      box(200, 200, "2"),
    ];
    const drawing = {
      items: [
        ...[whole, one, two],
        to(whole, one, { startHead: "diamond" }),
        to(whole, two, { startHead: "diamondOpen" }),
      ],
    };
    const [p, q] = joining(tidied(drawing).drawing);
    expect(p!.from.at).toBeLessThan(q!.from.at!);
  });
});
