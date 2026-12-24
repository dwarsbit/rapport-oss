import { describe, expect, it } from "vitest";
import { hasFormulas } from "./formula";
import { boxAround, grown, middle, touches } from "./geometry";
import { boxOfCell, cellAt } from "./grid";
import {
  fromJson,
  hasGrid,
  holdsItems,
  isArrow,
  isShape,
  toJson,
  whole,
  type Drawing,
} from "./model";
import { shapesOf } from "./scene";
import { fitted } from "./shapes";
import { drawnArrow } from "./scene";
import { TEMPLATES } from "./templates";

const all: [string, Drawing][] = TEMPLATES.flatMap(({ id, versions, draw }) =>
  (versions?.options ?? [id]).map((_, version): [string, Drawing] => [
    `${id} ${version + 1}`,
    draw(version),
  ]),
);

describe.each(all)("the template %s", (_, drawing) => {
  it("opens as it was written", () => {
    const read = fromJson(toJson(drawing))!;
    expect(read.items).toHaveLength(drawing.items.length);
    expect(whole(drawing)).toBe(drawing);
    expect(toJson(read)).toBe(toJson(drawing));
    // The cards show before anything large is loaded.
    expect(hasFormulas(drawing)).toBe(false);
  });

  it("has room for its text, and nothing on top of something else", () => {
    const shapes = drawing.items.filter(isShape);
    // What is in lanes is inside one of them.
    const [sheet] = shapes.filter(holdsItems);
    const loose = shapes.filter((shape) => shape !== sheet);
    for (const shape of shapes) {
      expect(fitted(shape).height).toBeCloseTo(shape.height, 0);
      expect(fitted(shape).width).toBeCloseTo(shape.width, 0);
    }
    for (const shape of loose) {
      for (const other of loose)
        if (other !== shape) expect(touches(shape, other)).toBe(false);
      if (!sheet || !hasGrid(sheet)) continue;
      const lane = boxOfCell(sheet, { ...cellAt(sheet, middle(shape))!, column: 1 });
      expect(boxAround([lane, grown(shape, 6)])).toEqual(lane);
    }
    const map = shapesOf(drawing);
    for (const arrow of drawing.items.filter(isArrow)) {
      if (!arrow.text.length) continue;
      const { label } = drawnArrow(arrow, map);
      for (const shape of loose) expect(touches(grown(label, -4), shape)).toBe(false);
    }
  });
});
