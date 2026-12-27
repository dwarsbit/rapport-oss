import {
  boxOfCell,
  cellsOf,
  inserted,
  sameCell,
  withKey,
  without,
  type Axis,
  type Changed,
  type Key,
} from "../grid";
import {
  hasGrid,
  holdsItems,
  isArrow,
  isMute,
  isPicture,
  isShape,
  newPicture,
  newShape,
  SIZES,
  styleFields,
  textOf,
  textsOf,
  tidyText,
  MOST_LABELS,
  withTexts,
  type Drawing,
  type Gridded,
  type Item,
  type LabelView,
  type Mask,
  type Picture,
  type PictureShape,
  type Point,
  type Run,
  type Shape,
  type DrawnKind,
  type Side,
  type Small,
  type TextStyle,
} from "../model";
import { formulaOf, hasFormulas, loadFormulas, readyFor } from "../formula";
import { onSheet, wholeBox } from "../crop";
import { labelsOf } from "../labels";
import { boundsOf, shapesOf } from "../scene";
import { bringIn, MOST_TEXT, newBox, PictureProblem, type Pixels } from "../pixels";
import { fitted } from "../shapes";
import { mayTidy, tidied, type Way } from "../tidy";
import {
  added,
  aligned,
  boxOfItems,
  changed,
  extended,
  grouped,
  keptLevels,
  moved,
  ordered,
  regridded,
  removed,
  spread,
  turnedShapes,
  ungrouped,
  unitOf,
  withInside,
  type Alignment,
  type Ids,
  type Order,
} from "./arrange";
import { copiedStyle, copyStyle, placed, readClipboard } from "./clipboard";
import {
  dragFrame,
  dragUnder,
  replacedBy,
  uncropped,
  withMask,
  withoutHidden,
} from "./crop";
import {
  freeSpot,
  spotAt,
  withLabel,
  withLabels,
  withoutLabel,
  withWords,
  wordsOf,
  type Place,
} from "./labels";
import { toGrid } from "./snap";
import type { DrawingStore } from "./store";
import type { EditorState, OpenFormula, Style } from "./store";
import { aroundCaret, mayHoldTex, trimmed, withTypedFormulas } from "./type";
import type { Viewport } from "./viewport";

/** What "Tidy up" is for: the shapes that are selected, or null for the whole drawing. */
const toTidy = ({ drawing, selected }: EditorState): Ids | null => {
  const shapes = drawing.items.filter((one) => isShape(one) && selected.has(one.id));
  const [only, more] = shapes;
  // A frame or lanes by themselves stand for what is in them.
  const whole = only && !more && isShape(only) && holdsItems(only);
  return more || (whole && mayTidy(drawing, selected)) ? selected : null;
};
/** Whether "Tidy up" has arrows to go by. */
export const canTidy = (state: EditorState): boolean =>
  mayTidy(state.drawing, toTidy(state));

/** Everything the buttons, the menu and the keyboard do, in one place. */
export function commandsOf(store: DrawingStore, viewport: Viewport) {
  const state = () => store.get();
  /** Which words of the item are typed. */
  const placeNow = (): Place => state().label ?? state().cell;
  /** Selects new items, and brings them into view. */
  const show = (drawing: Drawing, items: readonly Item[]) => {
    const ids = new Set(items.map(({ id }) => id));
    store.change(drawing, { selected: ids, inside: null, tool: "select" });
    const box = boxOfItems(drawing, ids);
    if (box) viewport.reveal(box);
  };
  const pictureNow = (id: string | null | undefined) =>
    state().drawing.items.find(
      (item): item is PictureShape => item.id === id && isPicture(item),
    );
  /** The one picture that is selected. */
  const pictureHere = () => {
    const [item, more] = store.selection;
    return item && !more && isPicture(item) ? item : undefined;
  };
  /** Changes some of what is known about the pictures that are selected. */
  const about = (fields: Partial<Picture>, key?: string) => {
    const { drawing, selected } = state();
    const next = changed(drawing, selected, (item) =>
      isPicture(item) ? { ...item, picture: { ...item.picture, ...fields } } : item,
    );
    store.change(next, {}, key);
  };
  const withPicture = (next: PictureShape) =>
    changed(state().drawing, new Set([next.id]), () => next);
  /** Reads files as pictures, and says over the sheet how that goes. */
  const readPictures = async (files: readonly Blob[], drawing: () => Drawing) => {
    store.set({ notice: { is: "adding" } });
    const read: Pixels[] = [];
    const problems: { reason: PictureProblem["reason"]; name: string | null }[] = [];
    for (const file of files)
      try {
        read.push(await bringIn(file, roomIn(drawing(), read)));
      } catch (error) {
        const name = (file instanceof File && file.name) || null;
        problems.push({ reason: reasonOf(error), name });
      }
    const [problem, more] = problems;
    store.set({
      notice: problem
        ? { is: "problem", ...problem, ...(more ? { name: null } : {}) }
        : null,
    });
    // Something may have been typed or dragged while they were read.
    commands.doneTyping();
    return read;
  };
  const tidyFrom = (before: Drawing, ids: Ids | null, wish: Way | null) => {
    const { drawing: after, way } = tidied(before, ids, wish);
    const { selected } = state();
    store.change(after, {
      tool: "select",
      tidy: { before, after, ids, selected, way },
    });
    const box = ids && boxOfItems(after, ids);
    if (box) viewport.present(box);
    else viewport.fit();
  };
  let pastes = 0;
  /** What sets formulas was loaded for an earlier paste. */
  let pasted = false;
  let waiting = Promise.resolve();
  /** The row that was added by going on after the last one. */
  let fresh: { id: string; row: number } | null = null;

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
      if (hasFormulas({ items }) && !pasted) {
        void readyFor({ items }).then(() => {
          pasted = true;
          commands.paste(items, at);
        });
        return;
      }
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
    /** Adds a template: on an empty sheet all of it in view, else beside what is drawn. */
    insert(template: Drawing) {
      commands.doneTyping();
      const { drawing } = state();
      if (!drawing.items.length) {
        store.change({ items: placed(template.items, { by: 0 }) }, { tool: "select" });
        return viewport.fit();
      }
      const all = boxOfItems(drawing, new Set(drawing.items.map(({ id }) => id)))!;
      const box = boxOfItems(template, new Set(template.items.map(({ id }) => id)))!;
      const copies = placed(template.items, {
        x: all.x + all.width + BESIDE + box.width / 2,
        y: all.y + box.height / 2,
      });
      show(added(drawing, ...copies), copies);
    },
    /**
     * Puts a drawing that the assistant changed on the sheet, as one step to undo. When it did
     * `earlier` for the same question, and nothing was done since, both are one step.
     */
    draft(next: Drawing, earlier: Drawing | null) {
      commands.doneTyping();
      if (earlier && state().drawing === earlier) store.undo();
      const kept = new Set(next.items.map(({ id }) => id));
      const selected = [...state().selected].filter((id) => kept.has(id));
      store.change(next, {
        tool: "select",
        selected: new Set(selected),
        inside: null,
        crop: null,
      });
    },
    /** A copy starts the count again: the first paste lands beside it. */
    copied() {
      pastes = 0;
    },
    async pasteFromMenu(at?: Point) {
      const { items, files } = await readClipboard();
      if (files.length) await commands.addPictures(files, at);
      else commands.paste(items, at);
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
    /** Lays out what the arrows connect, and shows the bar that can turn it or take it back. */
    tidy() {
      commands.doneTyping();
      if (canTidy(state())) tidyFrom(state().drawing, toTidy(state()), null);
    },
    /** The same again, but with the arrows going this way. It stays one step to undo. */
    tidyTo(way: Way) {
      const { tidy, drawing } = state();
      if (!tidy || tidy.after !== drawing) return;
      if (tidy.before !== tidy.after) store.undo();
      tidyFrom(tidy.before, tidy.ids, way);
    },
    /** Leaves it as it is now, without the bar. */
    keepTidy() {
      store.set({ tidy: null });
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
        !isShape(item) || !selected.has(item.id)
          ? item
          : isPicture(item)
            ? sized(item, size)
            : fitted({
                ...item,
                ...size,
                ...(item.kind === "text" && size.width ? { wraps: true } : {}),
              }),
      );
      store.change(keptLevels(drawing, { items }));
    },
    /** A quarter turn clockwise, or back. */
    turn(back = false) {
      const { drawing, selected } = state();
      store.change(turnedShapes(drawing, selected, back ? 270 : 90));
    },

    /* ---------- Rows and columns ---------- */

    /** Changes the shapes with rows and columns that are selected. */
    regrid(change: (shape: Gridded) => Gridded) {
      const { drawing, selected } = state();
      store.change(
        changed(drawing, selected, (item) => (hasGrid(item) ? change(item) : item)),
      );
    },
    /** Adds, removes or moves a row or column of a shape. */
    regridOne(id: string, axis: Axis, change: (shape: Gridded) => Changed | null) {
      commands.doneTyping();
      const { drawing } = state();
      const shape = gridIn(drawing, id);
      const next = shape && change(shape);
      if (next) store.change(regridded(drawing, shape, next, axis));
    },
    /** Adds a row or column at the end, and starts typing in it. */
    grow(id: string, axis: Axis) {
      const shape = gridIn(state().drawing, id);
      if (!shape) return;
      const { rows, columns } = shape.grid;
      const at = axis === "row" ? rows.length : columns.length;
      commands.regridOne(id, axis, (one) => inserted(one, axis, at));
      // The name of a field comes before its key.
      const column = shape.kind === "entity" ? 1 : 0;
      commands.type(
        id,
        null,
        axis === "row" ? { row: at, column } : { row: 0, column: at },
      );
    },
    /** Says which key the field someone types in is. Typing goes on. */
    key(key: Key) {
      const { editing, cell, selected } = state();
      const id = editing ?? [...selected][0];
      if (id === undefined || !cell || cell.row < 0) return;
      commands.doneTyping(true);
      const { drawing } = state();
      store.change(
        changed(drawing, new Set([id]), (item) =>
          hasGrid(item) ? withKey(item, cell.row, key) : item,
        ),
      );
      commands.type(id, null, cell, Infinity);
    },
    /**
     * From the cell someone types in to another: the next or the one before, or the one under it.
     * After the last one, a table gets a new row. False when there is nowhere to go.
     */
    step(way: "next" | "back" | "under"): boolean {
      const { editing, cell, drawing } = state();
      const shape = editing === null ? null : gridIn(drawing, editing);
      if (!shape || !cell) return false;
      const cells = cellsOf(shape);
      const at = cells.findIndex((one) => sameCell(one, cell));
      // The name of a field comes before its key, which is there to pick in the panel.
      const start = shape.kind === "entity" ? 1 : 0;
      const next =
        way === "under"
          ? cells.find(
              ({ row, column }) =>
                row > cell.row && column === (cell.row < 0 ? start : cell.column),
            )
          : way === "next"
            ? cells.find(({ row, column }, i) => i > at && (row < 0 || column >= start))
            : cells[at - 1];
      if (next) {
        commands.doneTyping(true);
        commands.type(shape.id, null, next);
        return true;
      }
      if (way === "back" || (shape.kind !== "table" && shape.kind !== "entity"))
        return false;
      const row = shape.grid.rows.length;
      const last = cellsIn(shape, row - 1).every((text) => !text.length);
      // Enter in an empty row at the end is the way out of the table.
      if (last && way === "under") return false;
      commands.doneTyping(true);
      const { drawing: now } = state();
      const ends = gridIn(now, shape.id);
      if (!ends) return false;
      store.change(regridded(now, ends, inserted(ends, "row", row), "row"));
      fresh = { id: shape.id, row };
      commands.type(shape.id, null, {
        row,
        column: way === "under" ? cell.column : start,
      });
      return true;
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
      // A picture without a border has no line to give to a shape.
      const lined = lineWidth > 0 || store.selection.every(isPicture);
      store.style({
        ...(lined ? { color, lineWidth, lineStyle } : {}),
        font,
        // An arrow's label is smaller than a shape's text, and stays so.
        ...(store.selection.every((item) => isArrow(item) === isArrow(from))
          ? { size }
          : {}),
        ...(isArrow(from)
          ? { route: from.route, startHead: from.startHead, endHead: from.endHead }
          : hasGrid(from) || store.selection.some(hasGrid)
            ? {}
            : { align: from.align }),
      });
    },
    /** A look for all of the text, or off when all of it has it already. */
    toggle(look: TextLook) {
      commands.doneTyping();
      const { drawing, selected, label } = state();
      const on = !hasLook(store.selection, look, label);
      const next: TextStyle & { small?: Small | undefined } =
        look === "up" || look === "down"
          ? { small: on ? look : undefined }
          : { [look]: on };
      const items = drawing.items.map((item) => {
        if (!selected.has(item.id)) return item;
        const change = (text: readonly Run[]) =>
          tidyText(text.map((run) => ({ ...run, ...next })));
        // All cells of a table, or else the words that are worked on.
        const styled = hasGrid(item)
          ? withTexts(item, change)
          : withWords(item, label, change(wordsOf(item, label)));
        return isShape(styled) ? fitted(styled) : styled;
      });
      store.change({ items });
    },

    /** Gives an item or a label other words, from a field in the panel. */
    rewrite(id: string, label: number | null, text: Run[], key = "") {
      const { drawing } = state();
      const next = changed(drawing, new Set([id]), (item) => {
        const changed = withWords(item, label, text);
        return isShape(changed) ? fitted(changed) : changed;
      });
      store.change(next, { label }, key);
    },
    /** Writes something after the text of the one thing that is selected. */
    write(text: string) {
      commands.doneTyping();
      const [item] = store.selection;
      if (!item || isMute(item) || hasGrid(item)) return;
      const { label } = state();
      const words = wordsOf(item, label);
      const { bold, italic } = words.at(-1) ?? {};
      const next = {
        text,
        ...styleFields({ bold: bold ?? false, italic: italic ?? false }),
      };
      commands.rewrite(item.id, label, tidyText([...words, next]));
    },

    /** A shape of the usual size in the middle of the window, for the keyboard. */
    add(kind: DrawnKind) {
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
    /**
     * Adds files as pictures: with their middle at a place, or in the middle of the window. Several
     * stand beside each other.
     */
    async addPictures(files: readonly Blob[], at?: Point) {
      if (!files.length) return;
      commands.doneTyping();
      const read = await readPictures(files, () => state().drawing);
      if (!read.length) return;
      const seen = viewport.shown();
      const center = at ?? {
        x: seen.x + seen.width / 2,
        y: seen.y + seen.height / 2,
      };
      const pictures = inRow(read, center, !at);
      show(added(state().drawing, ...pictures), pictures);
    },
    quiet() {
      store.set({ notice: null });
    },
    /** Puts another picture in the place of this one. */
    async replace(id: string, file: Blob) {
      const others = () => removed(state().drawing, new Set([id]));
      const [pixels] = await readPictures([file], others);
      const shape = pictureNow(id);
      if (pixels && shape) store.change(withPicture(replacedBy(shape, pixels)));
    },

    /* ---------- Labels and what else is said about a picture ---------- */

    describe(description: string) {
      about({ description }, "description");
    },
    letter(letter: string) {
      about({ letter });
    },
    showLabels(show: LabelView) {
      about({ show });
    },
    selectLabel(label: number | null) {
      if (state().label !== label) store.set({ label });
    },
    /** Turns on the tool that labels each spot someone clicks, or off again. */
    labelSpots() {
      commands.doneTyping();
      store.set({ tool: state().tool === "label" ? "select" : "label" });
    },
    /** Puts a label on a place of the picture that is selected, and starts typing its words. */
    addLabel(at?: Point) {
      commands.doneTyping();
      const shape = pictureHere();
      if (!shape || shape.picture.labels.length >= MOST_LABELS) return;
      const spot = { ...spotAt(shape, at ?? freeSpot(shape)), text: [] };
      const label = shape.picture.labels.length;
      store.preview(withPicture(withLabels(shape, [...shape.picture.labels, spot])));
      commands.type(shape.id, null, label);
    },
    removeLabel(label: number) {
      const shape = pictureHere();
      if (shape) store.change(withPicture(withoutLabel(shape, label)), { label: null });
    },
    /** Puts its words where we would. */
    placeLabel(label: number) {
      const shape = pictureHere();
      if (!shape) return;
      const next = withLabel(shape, label, ({ x, y, text }) => ({ x, y, text }));
      store.change(withPicture(next));
    },
    moveSpot(by: Point) {
      const { label } = state();
      const shape = pictureHere();
      const old = label === null ? undefined : shape?.picture.labels[label];
      if (!shape || !old) return;
      const at = onSheet(shape, old);
      const to = spotAt(shape, { x: at.x + by.x, y: at.y + by.y });
      const next = withLabel(shape, label!, (one) => ({ ...one, ...to }));
      store.change(withPicture(next), {}, "move spot");
    },

    /* ---------- Cropping ---------- */

    /** Shows all of a picture, with a frame around the part to keep. */
    crop(id: string) {
      commands.doneTyping();
      const shape = pictureNow(id);
      if (!shape) return;
      store.set({ crop: id, selected: new Set([id]), tool: "select" });
      const box = wholeBox(shape);
      const room = CROP_BAR / viewport.latest.current.k;
      viewport.reveal({ ...box, height: box.height + room });
    },
    /** Moves the picture under its frame. */
    cropUnder(by: Point) {
      const shape = pictureNow(state().crop);
      if (shape) store.preview(withPicture(dragUnder(shape, by)));
    },
    /** Makes the frame larger or smaller, at its right or its bottom. */
    cropSize(by: Point) {
      const shape = pictureNow(state().crop);
      const corner = [by.x ? 1 : 0, by.y ? 1 : 0] as const;
      if (shape) store.preview(withPicture(dragFrame(shape, corner, by)));
    },
    cropNothing() {
      const shape = pictureNow(state().crop);
      if (shape) store.preview(withPicture(uncropped(shape)));
    },
    cancelCrop() {
      store.set({ crop: null });
      store.cancel();
    },
    /** Cuts what is selected to a shape. */
    mask(mask: Mask) {
      const { drawing, selected, crop } = state();
      const next = changed(drawing, selected, (item) =>
        isPicture(item) ? withMask(item, mask) : item,
      );
      if (crop) store.preview(next);
      else store.change(next);
    },
    /** Leaves out the pixels that don't show, for good. */
    async deleteHidden(id: string) {
      commands.doneTyping();
      const shape = pictureNow(id);
      if (!shape) return;
      const next = await withoutHidden(shape);
      if (pictureNow(id) === shape) store.change(withPicture(next));
    },
    /** Adds a shape beside this one, with an arrow to it. */
    extend(shape: Shape, side: Side) {
      const { drawing, arrow } = state();
      const next = extended(drawing, shape, side, arrow);
      show(next.drawing, [next.shape]);
    },

    /* ---------- Typing ---------- */

    /** Starts typing in an item: in a cell or a label, or else in its own text or first cell. */
    type(
      id: string,
      first: string | null = null,
      at: Place = null,
      after: number | null = null,
    ) {
      const { drawing, tool, typings } = state();
      const item = drawing.items.find((one) => one.id === id);
      if (!item || isMute(item)) return;
      const place = hasGrid(item) ? (at ?? cellsOf(item)[0] ?? null) : at;
      const label = typeof place === "number" ? place : null;
      const cell = typeof place === "number" ? null : place;
      const [only, more] = wordsOf(item, place);
      const now = {
        selected: new Set([id]),
        label,
        // The next click labels another spot.
        tool: tool === "label" && label !== null ? tool : ("select" as const),
      };
      // A text that is one formula has nothing else to type in.
      if (first === null && only?.formula && !more) {
        store.set(now);
        return commands.openFormula(
          id,
          { before: [], after: [], tex: only.formula },
          cell,
        );
      }
      store.set({
        ...now,
        editing: id,
        cell,
        typings: typings + 1,
        first,
        after,
        formula: null,
      });
      const words =
        label !== null && isPicture(item)
          ? labelsOf(item).labels.find(({ index }) => index === label)?.words
          : hasGrid(item) && cell
            ? boxOfCell(item, cell)
            : undefined;
      viewport.reveal(
        words ?? (isShape(item) ? item : boundsOf(item, shapesOf(drawing))),
      );
    },
    typed(id: string, text: Run[], place = placeNow()) {
      const next = changed(state().drawing, new Set([id]), (item) => {
        const changed = withWords(item, place, text);
        // Its cells made room for their words already.
        return isShape(changed) && !hasGrid(changed) ? fitted(changed) : changed;
      });
      store.preview(next);
    },
    /** Typing is done, also of a formula, and so is cropping. A text without words goes. */
    doneTyping(goesOn = false) {
      const { editing, formula, drawing, crop, label } = state();
      if (crop) {
        store.set({ crop: null });
        return store.finish();
      }
      const place = placeNow();
      const id = editing ?? formula?.id;
      if (id === undefined) return;
      const item = drawing.items.find((one) => one.id === id);
      store.set({ editing: null, formula: null });
      if (!item) return store.finish();
      const words = wordsOf(item, place);
      const text = trimmed(formula ? textWith(formula) : words);
      if (item.kind === "text" && !text.length) {
        store.preview(removed(drawing, new Set([id])), { selected: new Set() });
        return store.finish();
      }
      if (label !== null && isPicture(item) && !text.length) {
        const old = store.before.items.find((one) => one.id === id);
        // A new one without words was never there.
        if (old && isPicture(old) && !old.picture.labels[label]) return store.cancel();
        store.preview(withPicture(withoutLabel(item, label)), { label: null });
        return store.finish();
      }
      const set = withTypedFormulas(text, (tex) => formulaOf(tex) !== null);
      if (!sameText(set, words)) commands.typed(id, set, place);
      store.finish();
      if (mayHoldTex(set)) commands.setTyped(id, place);
      if (goesOn || !fresh) return;
      // A row that Tab or Enter added, and that nothing was typed in, was one too many.
      const { row } = fresh;
      const shape = fresh.id === id ? gridIn(state().drawing, id) : null;
      fresh = null;
      if (!shape || row !== shape.grid.rows.length - 1) return;
      const one = without(shape, "row", row);
      if (one && cellsIn(shape, row).every((text) => !text.length))
        store.change(regridded(state().drawing, shape, one, "row"));
    },
    /** Makes formulas of the LaTeX typed between dollar signs, once we can set it. */
    setTyped(id: string, place: Place = null) {
      const wordsNow = () => {
        const item = state().drawing.items.find((one) => one.id === id);
        return item && wordsOf(item, place);
      };
      const before = wordsNow();
      if (!before || !mayHoldTex(before)) return;
      waiting = loadFormulas().then(
        () => {
          const { editing, formula } = state();
          if (wordsNow() !== before || editing === id || formula?.id === id) return;
          const text = withTypedFormulas(before, (tex) => formulaOf(tex) !== null);
          if (sameText(text, before)) return;
          commands.typed(id, text, place);
          store.finish();
        },
        // It stays as it was typed.
        () => {},
      );
    },
    /** Waits for the formulas that were typed last. */
    settled: () => waiting,

    /* ---------- Formulas ---------- */

    /** Adds a formula where someone is typing, or after the text of what is selected. */
    addFormula() {
      const { editing, formula, label } = state();
      if (formula) return;
      if (editing !== null) {
        const around = aroundCaret();
        if (around) commands.openFormula(editing, { ...around, tex: "", typing: true });
        return;
      }
      const [item] = store.selection;
      if (!item || isMute(item) || hasGrid(item)) return;
      const words = wordsOf(item, label);
      const [only, more] = words;
      if (only?.formula && !more) return commands.type(item.id, null, label);
      const space = words.length && !/\s$/.test(textOf(words));
      const before = space ? [...words, { text: " " }] : words;
      commands.openFormula(item.id, { before, after: [], tex: "" });
    },
    /** Opens the field for a formula below its item. */
    openFormula(
      id: string,
      formula: Omit<OpenFormula, "id" | "typing"> & { typing?: boolean },
      cell = state().cell,
    ) {
      const { drawing, label } = state();
      const item = drawing.items.find((one) => one.id === id);
      if (!item) return;
      store.set({
        editing: null,
        formula: { typing: false, ...formula, id },
        cell,
        selected: new Set([id]),
        label,
        tool: "select",
      });
      const box =
        hasGrid(item) && cell
          ? boxOfCell(item, cell)
          : isShape(item)
            ? item
            : boundsOf(item, shapesOf(drawing));
      const room = FIELD_HEIGHT / viewport.latest.current.k;
      viewport.reveal({ ...box, height: box.height + room });
    },
    /** What is in the field now. The drawing follows as long as it can be set. */
    typedFormula(tex: string) {
      const { formula } = state();
      if (!formula) return;
      const now = { ...formula, tex };
      store.set({ formula: now });
      if (!tex.trim() || formulaOf(tex.trim())) commands.typed(now.id, textWith(now));
    },
    /** The formula is done: typing goes on after it, where it was. */
    doneFormula(remove = false) {
      const { formula: open } = state();
      if (!open) return;
      const formula = remove ? { ...open, tex: "" } : open;
      if (remove) store.set({ formula });
      if (!formula.typing) return commands.doneTyping();
      commands.typed(formula.id, textWith(formula));
      const text = tidyText(formula.before);
      const after =
        text.filter((run) => run.formula).length + (formula.tex.trim() ? 1 : 0);
      store.set({ formula: null, editing: formula.id, first: null, after });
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

const gridIn = ({ items }: Drawing, id: string): Gridded | null => {
  const item = items.find((one) => one.id === id);
  return item && hasGrid(item) ? item : null;
};
const cellsIn = ({ grid }: Gridded, row: number) => grid.cells[row] ?? [];

const sameText = (one: readonly Run[], other: readonly Run[]) =>
  JSON.stringify(one) === JSON.stringify(other);
/** The text of an item with the formula as it is in the field. */
const textWith = ({ before, tex, after }: OpenFormula): Run[] =>
  tidyText([...before, { text: "", formula: tex }, ...after]);
const reasonOf = (error: unknown): PictureProblem["reason"] =>
  error instanceof PictureProblem ? error.reason : "unreadable";

/** How many characters pictures may still take. The same one twice counts once. */
const roomIn = ({ items }: Drawing, more: readonly Pixels[] = []): number => {
  const all = new Set([
    ...items.filter(isPicture).map(({ picture }) => picture.src),
    ...more.map(({ src }) => src),
  ]);
  return Math.max(0, MOST_TEXT - [...all].reduce((sum, { length }) => sum + length, 0));
};

const APART = 20;

/** New pictures beside each other, around a place. */
export function inRow(
  read: readonly Pixels[],
  { x, y }: Point,
  grid = false,
): PictureShape[] {
  const boxes = read.map(({ natural }) => newBox(natural));
  const all = boxes.reduce((sum, { width }) => sum + width + APART, -APART);
  const place = (value: number) => (grid ? toGrid(value) : Math.round(value));
  let left = place(x - all / 2);
  return read.map(({ src, width, height }, i) => {
    const box = { ...boxes[i]!, x: left, y: place(y - boxes[i]!.height / 2) };
    left += box.width + APART;
    return newPicture({ src, width, height }, box);
  });
}

/** A picture with one of its sides as typed: the other follows. */
const sized = (
  item: PictureShape,
  { width, height }: { width?: number; height?: number },
): PictureShape => {
  const by = width ? width / item.width : height ? height / item.height : 1;
  return { ...item, width: item.width * by, height: item.height * by };
};

/** Between a drawing and a template that is added to it. */
const BESIDE = 80;
/** About as high as the field for a formula, with the space above it. */
const FIELD_HEIGHT = 250;
/** As high as the bar below a picture that is cropped, with the space around it. */
const CROP_BAR = 80;

/** What the buttons for text turn on and off. */
export type TextLook = "bold" | "italic" | Small;

/** Whether all text of these items has a look. */
export const hasLook = (
  items: readonly Item[],
  look: TextLook,
  label: number | null = null,
): boolean => {
  const runs = items
    .flatMap((item) => (hasGrid(item) ? textsOf(item).flat() : wordsOf(item, label)))
    .filter(({ text }) => text.trim());
  return (
    runs.length > 0 &&
    runs.every((run) =>
      look === "up" || look === "down" ? run.small === look : run[look],
    )
  );
};
