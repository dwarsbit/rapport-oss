import { describe, expect, it, vi } from "vitest";
import { isArrow, newArrow, newShape, type Arrow, type Shape } from "../model";
import { moved, removed } from "./arrange";
import { DrawingStore } from "./store";

const shape = newShape("rounded", { x: 0, y: 0, width: 100, height: 50 });
const arrow = newArrow({ shape: shape.id }, { x: 300, y: 25 });
const open = () => {
  const store = new DrawingStore({ items: [shape, arrow] });
  store.select([shape.id]);
  const steps = vi.fn();
  store.onStep(steps);
  return { store, steps, x: () => (store.get().drawing.items[0] as Shape).x };
};
const by = (store: DrawingStore, x: number) =>
  moved(store.get().drawing, store.get().selected, { x, y: 0 });

describe("steps", () => {
  it("goes back and forth, with the selection", () => {
    const { store, steps } = open();
    store.change(removed(store.get().drawing, new Set([shape.id])), {
      selected: new Set(),
    });
    expect(store.get()).toMatchObject({ drawing: { items: [] }, mayUndo: true });
    store.undo();
    expect(store.get().drawing.items).toEqual([shape, arrow]);
    expect([...store.get().selected]).toEqual([shape.id]);
    expect(store.get()).toMatchObject({ mayUndo: false, mayRedo: true });
    store.redo();
    expect(store.get().drawing.items).toEqual([]);
    expect(steps).toHaveBeenCalledTimes(3);
  });

  it("makes one step of a drag, and none of one that is called off", () => {
    const { store, steps, x } = open();
    const start = store.get().drawing;
    for (const to of [1, 2, 3])
      store.preview(moved(start, store.get().selected, { x: to, y: 0 }));
    expect(steps).not.toHaveBeenCalled();
    store.finish();
    expect(steps).toHaveBeenCalledTimes(1);
    store.preview(by(store, 50));
    store.cancel();
    expect(x()).toBe(3);
    store.undo();
    expect(x()).toBe(0);
    expect(store.get().mayUndo).toBe(false);
  });

  it("makes one step of quick presses of the same key", () => {
    vi.useFakeTimers();
    const { store, x } = open();
    store.change(by(store, 1), {}, "move");
    store.change(by(store, 1), {}, "move");
    vi.advanceTimersByTime(2000);
    store.change(by(store, 1), {}, "move");
    vi.useRealTimers();
    store.undo();
    expect(x()).toBe(2);
    store.undo();
    expect(x()).toBe(0);
  });
});

it("styles only what has that style, and keeps an arrow's for the next one", () => {
  const { store } = open();
  store.select([shape.id, arrow.id]);
  store.style({ color: "plum", endHead: "open", align: "left" });
  const [box, line] = store.get().drawing.items as [Shape, Arrow];
  expect(box).toMatchObject({ color: "plum", align: "left" });
  expect(box).not.toHaveProperty("endHead");
  expect(line).toMatchObject({ color: "plum", endHead: "open" });
  expect(isArrow(line) && "align" in line).toBe(false);
  expect(store.get().arrow.endHead).toBe("open");
});
