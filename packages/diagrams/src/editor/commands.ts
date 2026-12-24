import {
  isArrow,
  isShape,
  newShape,
  SIZES,
  textOf,
  tidyText,
  type Drawing,
  type Item,
  type Point,
  type Run,
  type Shape,
  type ShapeKind,
  type Side,
} from "../model";
import { boundsOf, shapesOf } from "../scene";
import { fitted } from "../shapes";
import {
  added,
  aligned,
  boxOfItems,
  extended,
  grouped,
  moved,
  ordered,
  removed,
  spread,
  ungrouped,
  unitOf,
  withInside,
  type Alignment,
  type Order,
} from "./arrange";
import { copiedStyle, copyStyle, placed, readClipboard } from "./clipboard";
import { toGrid } from "./snap";
import type { DrawingStore } from "./store";
import { type Style } from "./store";
import { trimmed } from "./type";
import type { Viewport } from "./viewport";

/** Everything the buttons, the menu and the keyboard do, in one place. */
export function commandsOf(store: DrawingStore, viewport: Viewport) {
  const state = () => store.get();
  /** Selects new items, and brings them into view. */
  const show = (drawing: Drawing, items: readonly Item[]) => {
    const ids = new Set(items.map(({ id }) => id));
    store.change(drawing, { selected: ids, inside: null, tool: "select" });
    const box = boxOfItems(drawing, ids);
    if (box) viewport.reveal(box);
  };
  let pastes = 0;

  const commands = {
    undo: store.undo,
    redo: store.redo,

    remove() {
      const { drawing, selected } = state();
      if (selected.size)
        store.change(removed(drawing, selected), { selected: new Set(), inside: null });
    },
    /** Goes into a group: the next click selects something in it. */
    enter(ids: readonly string[], group: string) {
      store.select(ids, group);
    },
    selectAll() {
      store.select(state().drawing.items.map(({ id }) => id));
    },
    duplicate() {
      const { drawing, selected } = state();
      if (!selected.size) return;
      const copies = placed(
        drawing.items.filter(({ id }) => withInside(drawing, selected).has(id)),
        { by: 20 },
      );
      show(added(drawing, ...copies), copies);
    },
    /** Pastes items: at a place, or a little over from where they were copied. */
    paste(items: readonly Item[], at?: Point) {
      if (!items.length) return;
      const { drawing } = state();
      pastes += 1;
      let copies = placed(items, at ?? { by: 20 * pastes });
      const box = boxOfItems({ items: copies }, new Set(copies.map(({ id }) => id)))!;
      const seen = viewport.shown();
      const inView =
        box.x < seen.x + seen.width &&
        box.x + box.width > seen.x &&
        box.y < seen.y + seen.height &&
        box.y + box.height > seen.y;
      if (!at && !inView)
        copies = placed(items, {
          x: seen.x + seen.width / 2,
          y: seen.y + seen.height / 2,
        });
      show(added(drawing, ...copies), copies);
    },
    /** A copy starts the count again: the first paste lands beside it. */
    copied() {
      pastes = 0;
    },
    async pasteFromMenu(at?: Point) {
      commands.paste(await readClipboard(), at);
    },

    move(by: Point) {
      const { drawing, selected } = state();
      store.change(moved(drawing, withInside(drawing, selected), by), {}, "move");
    },
    align(to: Alignment) {
      const { drawing, selected } = state();
      store.change(aligned(drawing, selected, to));
    },
    spread(axis: "x" | "y") {
      const { drawing, selected } = state();
      store.change(spread(drawing, selected, axis));
    },
    order(to: Order) {
      const { drawing, selected } = state();
      store.change(ordered(drawing, selected, to));
    },
    group() {
      const { drawing, selected } = state();
      if (selected.size > 1) store.change(grouped(drawing, selected), { inside: null });
    },
    ungroup() {
      const { drawing, selected } = state();
      store.change(ungrouped(drawing, selected), { inside: null });
    },
    /** A size typed in the panel. The top left stays where it is. */
    size(size: { width?: number; height?: number }) {
      const { drawing, selected } = state();
      const items = drawing.items.map((item) =>
        isShape(item) && selected.has(item.id)
          ? fitted({
              ...item,
              ...size,
              ...(item.kind === "text" && size.width ? { wraps: true } : {}),
            })
          : item,
      );
      store.change({ items });
    },

    style: (style: Style, key?: string) => store.style(style, key),
    copyStyle() {
      const [item] = store.selection;
      if (item) copyStyle(item);
    },
    pasteStyle() {
      const from = copiedStyle();
      if (!from) return;
      const { color, lineWidth, lineStyle, font, size } = from;
      store.style({
        color,
        lineWidth,
        lineStyle,
        font,
        // An arrow's label is smaller than a shape's text, and stays so.
        ...(store.selection.every((item) => isArrow(item) === isArrow(from))
          ? { size }
          : {}),
        ...(isArrow(from)
          ? { route: from.route, startHead: from.startHead, endHead: from.endHead }
          : { align: from.align }),
      });
    },
    /** Bold or italic for all of the text, or off when all of it is already. */
    toggle(style: "bold" | "italic") {
      const { drawing, selected } = state();
      const on = !hasStyle(store.selection, style);
      const items = drawing.items.map((item) => {
        if (!selected.has(item.id) || !item.text.length) return item;
        const text = tidyText(item.text.map((run) => ({ ...run, [style]: on })));
        return isShape(item) ? fitted({ ...item, text }) : { ...item, text };
      });
      store.change({ items });
    },

    /** A shape of the usual size in the middle of the window, for the keyboard. */
    add(kind: ShapeKind) {
      const { drawing } = state();
      const seen = viewport.shown();
      const [width, height] = SIZES[kind];
      let box = {
        x: toGrid(seen.x + seen.width / 2 - width / 2),
        y: toGrid(seen.y + seen.height / 2 - height / 2),
        width,
        height,
      };
      const taken = ({ x, y }: Point) =>
        drawing.items.some((item) => isShape(item) && item.x === x && item.y === y);
      while (taken(box)) box = { ...box, x: box.x + 20, y: box.y + 20 };
      const shape = newShape(kind, box);
      show(added(drawing, shape), [shape]);
      if (kind === "text") commands.type(shape.id);
    },
    /** Adds a shape beside this one, with an arrow to it. */
    extend(shape: Shape, side: Side) {
      const { drawing, arrow } = state();
      const next = extended(drawing, shape, side, arrow);
      show(next.drawing, [next.shape]);
    },

    /* ---------- Typing ---------- */

    /** Starts typing in an item. */
    type(id: string, first: string | null = null) {
      const { drawing } = state();
      const item = drawing.items.find((one) => one.id === id);
      if (!item) return;
      store.set({ editing: id, first, selected: new Set([id]), tool: "select" });
      const box = isShape(item) ? item : boundsOf(item, shapesOf(drawing));
      viewport.reveal(box);
    },
    typed(id: string, text: Run[]) {
      const { drawing } = state();
      store.preview({
        items: drawing.items.map((item) =>
          item.id !== id
            ? item
            : isShape(item)
              ? fitted({ ...item, text })
              : { ...item, text },
        ),
      });
    },
    /** Typing is done. A text without words goes. */
    doneTyping() {
      const { editing: id, drawing } = state();
      if (id === null) return;
      const item = drawing.items.find((one) => one.id === id);
      store.set({ editing: null });
      if (!item) return store.finish();
      const text = trimmed(item.text);
      if (item.kind === "text" && !text.length) {
        store.preview(removed(drawing, new Set([id])), { selected: new Set() });
        return store.finish();
      }
      if (textOf(text) !== textOf(item.text)) commands.typed(id, text);
      store.finish();
    },

    /* ---------- The keyboard's way through the drawing ---------- */

    /** Selects the next thing, in reading order. False after the last one. */
    next(back: boolean): Item | null {
      const { drawing, selected } = state();
      const shapes = shapesOf(drawing);
      const all = drawing.items
        .map((item) => ({ item, box: boundsOf(item, shapes) }))
        // Rows of 40 high: what is next to each other is read from the left.
        .sort(
          (a, b) =>
            Math.round(a.box.y / 40) - Math.round(b.box.y / 40) || a.box.x - b.box.x,
        );
      const places = all.flatMap(({ item }, i) => (selected.has(item.id) ? [i] : []));
      const at = !places.length
        ? back
          ? all.length - 1
          : 0
        : back
          ? places[0]! - 1
          : places.at(-1)! + 1;
      const found = all[at];
      if (!found) {
        store.select([]);
        return null;
      }
      store.select(unitOf(drawing, found.item.id, null).ids);
      viewport.reveal(found.box);
      return found.item;
    },
  };
  return commands;
}
export type Commands = ReturnType<typeof commandsOf>;

/** Whether all text of these items is in a style. */
export const hasStyle = (items: readonly Item[], style: "bold" | "italic"): boolean => {
  const runs = items.flatMap(({ text }) => text).filter(({ text }) => text.trim());
  return runs.length > 0 && runs.every((run) => run[style]);
};
