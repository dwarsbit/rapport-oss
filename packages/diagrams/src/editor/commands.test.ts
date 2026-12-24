// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from "vitest";
import { flipped, inserted, reordered, without } from "../grid";
import {
  newArrow,
  isShape,
  newShape,
  textOf,
  type Arrow,
  type Drawing,
  type Gridded,
  type Shape,
} from "../model";
import { readFontsFromDisk } from "../test-fonts";
import { regridded } from "./arrange";
import { canTidy, commandsOf } from "./commands";
import { DrawingStore, mayStillTidy } from "./store";
import type { Viewport } from "./viewport";

beforeAll(readFontsFromDisk);

const viewport = {
  reveal: () => {},
  fit: () => {},
  present: () => {},
  shown: () => ({ x: 0, y: 0, width: 800, height: 600 }),
} as unknown as Viewport;
const grid = (kind: Shape["kind"], width: number, height: number, y = 0) =>
  newShape(kind, { x: 0, y, width, height }) as Gridded;
const open = (...items: Drawing["items"]) => {
  const store = new DrawingStore({ items });
  const commands = commandsOf(store, viewport);
  const [first] = items;
  return {
    store,
    commands,
    shape: () => store.get().drawing.items[0] as Gridded,
    write: (text: string) => commands.typed(first!.id, [{ text }]),
    words: () =>
      (store.get().drawing.items[0] as Gridded).grid.cells.map((row) =>
        row.map(textOf),
      ),
  };
};

describe("typing in cells", () => {
  it("goes on to the next one, and adds a row after the last one", () => {
    const { store, commands, write, words } = open(grid("table", 240, 60));
    commands.type(store.get().drawing.items[0]!.id);
    for (const word of ["a", "b", "c", "d"]) {
      write(word);
      commands.step("next");
    }
    expect(store.get().cell).toEqual({ row: 2, column: 0 });
    write("e");
    commands.doneTyping();
    expect(words()).toEqual([
      ["a", "b"],
      ["c", "d"],
      ["e", ""],
    ]);
  });

  it("skips the keys of a database's table on the way forward", () => {
    const { store, commands, shape } = open(grid("entity", 216, 80));
    const cell = () => store.get().cell;
    commands.type(shape().id, null, { row: -1, column: 0 });
    commands.step("next");
    expect(cell()).toEqual({ row: 0, column: 1 });
    commands.step("back");
    expect(cell()).toEqual({ row: 0, column: 0 });
    commands.step("next");
    commands.step("next");
    commands.step("next");
    expect(cell()).toEqual({ row: 1, column: 1 });
    commands.type(shape().id, null, { row: -1, column: 0 });
    commands.step("under");
    expect(cell()).toEqual({ row: 0, column: 1 });
  });

  it("takes away a row that was added for nothing", () => {
    const { store, commands, shape } = open(grid("table", 240, 60));
    const height = shape().height;
    commands.type(shape().id, null, { row: 1, column: 1 });
    commands.typed(shape().id, [{ text: "x" }]);
    commands.step("under");
    expect(shape().grid.rows).toHaveLength(3);
    // Enter in the empty row ends the table.
    expect(commands.step("under")).toBe(false);
    commands.doneTyping();
    expect(shape().grid.rows).toHaveLength(2);
    expect(shape().height).toBe(height);
    expect(store.get().editing).toBeNull();
  });

  it("stops at the last lane, and at the first cell", () => {
    const { commands, shape } = open(grid("lanes", 400, 240));
    commands.type(shape().id);
    expect(commands.step("back")).toBe(false);
    expect(commands.step("next")).toBe(true);
    expect(commands.step("next")).toBe(false);
  });

  it("marks the key of the field someone types in", () => {
    const { store, commands, shape, write, words } = open(grid("entity", 216, 54));
    commands.type(shape().id, null, { row: 0, column: 1 });
    write("id");
    commands.key("PK");
    expect(store.get()).toMatchObject({ cell: { row: 0, column: 1 } });
    expect(store.get().editing).toBe(shape().id);
    expect(words()).toEqual([["PK", "id", ""]]);
  });
});

describe("rows of other shapes", () => {
  const [one, two] = [grid("entity", 216, 80), grid("entity", 216, 80, 300)];
  const arrow = newArrow({ shape: one.id, row: 1 }, { shape: two.id, row: 0 });
  const drawing = { items: [one, two, arrow] };
  const from = (next: Drawing) => (next.items[2] as Arrow).from;

  it("keep their arrows when they move", () => {
    expect(from(regridded(drawing, one, reordered(one, "row", 1, 0), "row"))).toEqual({
      shape: one.id,
      row: 0,
    });
    expect(from(regridded(drawing, one, inserted(one, "row", 0), "row"))).toEqual({
      shape: one.id,
      row: 2,
    });
  });

  it("leave them on the table when they go", () => {
    expect(from(regridded(drawing, one, without(one, "row", 1)!, "row"))).toEqual({
      shape: one.id,
    });
  });
});

describe("lanes", () => {
  const lanes = grid("lanes", 400, 240);
  const step = (y: number) => newShape("rounded", { x: 100, y, width: 80, height: 40 });
  const [first, second] = [step(40), step(160)];
  const drawing = { items: [lanes, first, second] };
  const places = (next: Drawing) =>
    next.items.slice(1).map((item) => [item.id, (item as Shape).y]);

  it("take what is in them along", () => {
    expect(
      places(regridded(drawing, lanes, reordered(lanes, "row", 0, 1), "row")),
    ).toEqual([
      [first.id, 160],
      [second.id, 40],
    ]);
  });

  it("go with what is in them", () => {
    expect(places(regridded(drawing, lanes, without(lanes, "row", 0)!, "row"))).toEqual(
      [[second.id, 40]],
    );
  });

  it("move their columns when they go down", () => {
    const down = flipped(lanes);
    const beside = newShape("rounded", { x: 140, y: 90, width: 80, height: 40 });
    const next = regridded(
      { items: [down, beside] },
      down,
      inserted(down, "column", 0),
      "column",
    );
    expect((next.items[1] as Shape).x).toBe(140 + down.grid.columns[0]!);
  });
});

describe("tidying up", () => {
  const messy = () => {
    const at = (x: number, y: number) =>
      newShape("rounded", { x, y, width: 140, height: 60 });
    const [a, b, c, d] = [at(0, 0), at(90, 130), at(-160, 260), at(500, 40)];
    const arrows = [
      newArrow({ shape: a.id }, { shape: b.id }),
      newArrow({ shape: b.id }, { shape: c.id }),
      newArrow({ shape: c.id }, { shape: d.id }),
    ];
    return { shapes: [a, b, c, d], items: [a, b, c, d, ...arrows] };
  };
  const places = (drawing: Drawing) =>
    drawing.items.filter(isShape).map(({ x, y }) => `${x} ${y}`);

  it("is one step to undo, also after going another way", () => {
    const { items } = messy();
    const { store, commands } = open(...items);
    const before = store.get().drawing;
    commands.tidy();
    expect(mayStillTidy(store.get())).toBe(true);
    expect(store.get().tidy?.way).toBe("down");
    const down = places(store.get().drawing);
    commands.tidyTo("right");
    expect(store.get().tidy?.way).toBe("right");
    const right = places(store.get().drawing);
    expect(right).not.toEqual(down);
    commands.tidyTo("down");
    expect(places(store.get().drawing)).toEqual(down);
    commands.undo();
    expect(store.get().drawing).toBe(before);
    expect(store.get().mayUndo).toBe(false);
    expect(mayStillTidy(store.get())).toBe(false);
  });

  it("makes no step of a drawing that is tidy", () => {
    const { store, commands } = open(...messy().items);
    commands.tidy();
    commands.keepTidy();
    const { drawing } = store.get();
    commands.tidy();
    expect(store.get().drawing).toBe(drawing);
    expect(store.get().tidy).toMatchObject({ before: drawing, after: drawing });
    commands.undo();
    expect(store.get().mayUndo).toBe(false);
  });

  it("is for the shapes that are selected, when there are more", () => {
    const { shapes, items } = messy();
    const { store, commands } = open(...items);
    const [a, b, c, d] = shapes.map(({ id }) => id) as [string, string, string, string];
    store.select([a, b]);
    commands.tidy();
    const now = places(store.get().drawing);
    expect(now.slice(2)).toEqual(places({ items }).slice(2));
    expect(now.slice(0, 2)).not.toEqual(places({ items }).slice(0, 2));
    commands.undo();
    // One shape is not enough to tidy: then it is all of them.
    store.select([a]);
    commands.tidy();
    expect(places(store.get().drawing).slice(2)).not.toEqual(
      places({ items }).slice(2),
    );
    commands.undo();
    store.select([b, d]);
    expect(canTidy(store.get())).toBe(false);
    commands.tidy();
    expect(store.get().drawing.items).toEqual(items);
    store.select([c, d]);
    expect(canTidy(store.get())).toBe(true);
  });

  it("stops offering the other way once something else is done", () => {
    const { store, commands } = open(...messy().items);
    commands.tidy();
    commands.selectAll();
    expect(mayStillTidy(store.get())).toBe(false);
    commands.move({ x: 1, y: 0 });
    const { drawing } = store.get();
    commands.tidyTo("right");
    expect(store.get().drawing).toBe(drawing);
  });
});
