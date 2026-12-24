import { distance, distanceTo, isLevel, middle, OUT } from "../geometry";
import {
  boxOfCell,
  cellAt,
  firstOf,
  linesOf,
  nearestCell,
  reordered,
  withLineAt,
  type Axis,
} from "../grid";
import {
  hasGrid,
  isArrow,
  isPicture,
  isShape,
  newArrow,
  newShape,
  onShape,
  SIDES,
  SIZES,
  type Arrow,
  type Box,
  type Drawing,
  type End,
  type Gridded,
  type Item,
  type PictureShape,
  type Point,
  type Shape,
  type DrawnKind,
  type Side,
} from "../model";
import { nearestLength, lengthOfAll, pointAt, routed } from "../route";
import { drawnArrow, shapesOf } from "../scene";
import { fitted, LIFE, onSide } from "../shapes";
import {
  added,
  boxOfItems,
  changed,
  isMessage,
  keptLevels,
  later,
  loosened,
  moved,
  regridded,
  resized,
  shapeLike,
  sizeAfter,
  unitOf,
  withInside,
} from "./arrange";
import { placed } from "./clipboard";
import type { Commands } from "./commands";
import { itemAt, itemsIn, shapeAt } from "./hit";
import { labelAt, labelsOf, placeBeside } from "../labels";
import { dragFrame, dragUnder } from "./crop";
import { spotAt, withLabel } from "./labels";
import { snapped, snappedPoint, toGrid, type Guide } from "./snap";
import type { DrawingStore } from "./store";
import type { Viewport } from "./viewport";

/** What a drag shows beside the drawing itself. */
export interface Hint {
  /** The box drawn to select what is in it. */
  marquee?: Box;
  /** The shape an arrow would end on, and the row. */
  target?: string;
  row?: number | undefined;
  /** The row or column that is being moved. */
  moving?: Box;
  /** Where letting go adds a shape. */
  ghost?: Shape;
  /** What letting go does. */
  tip?: { kind: "connect" | "add"; at: Point };
}

export interface Keys {
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** A drag that is going on. Places are on the sheet. */
export interface Drag {
  move: (at: Point, keys: Keys) => void;
  /** Letting go. `far` is false for a click. */
  done: (at: Point, far: boolean, keys: Keys) => void;
  /** Escape, or a second finger. */
  cancel?: () => void;
}

/** How near, in pixels of the window, counts as on it. */
const NEAR = 6;
/** How near a shape's edge an arrow holds on to that place. */
const HOLD = 12;

export type Corner = readonly [-1 | 0 | 1, -1 | 0 | 1];

export function gesturesOf(
  store: DrawingStore,
  viewport: Viewport,
  commands: Commands,
  setHint: (hint: Hint) => void,
) {
  const state = () => store.get();
  const near = () => NEAR / viewport.latest.current.k;
  const others = (drawing: Drawing, ids: ReadonlySet<string>) => {
    const seen = viewport.shown();
    return drawing.items.filter(isShape).filter(
      (shape) =>
        !ids.has(shape.id) &&
        // Lining up with something out of sight looks like a mistake.
        shape.x < seen.x + seen.width &&
        shape.x + shape.width > seen.x &&
        shape.y < seen.y + seen.height &&
        shape.y + shape.height > seen.y,
    );
  };
  const free = (keys: Keys) => keys.ctrlKey || keys.metaKey;

  /* ---------- Selecting and moving ---------- */

  /** Pressing on an item: a click selects it, a drag moves what is selected. */
  function press(item: Item, start: Point, keys: Keys): Drag {
    const { drawing, selected, inside } = state();
    const unit = unitOf(drawing, item.id, inside);
    const was = selected.has(item.id);
    const within = inside && item.groups.includes(inside) ? inside : null;
    if (keys.shiftKey) {
      const next = new Set(selected);
      if (!was) unit.ids.forEach((id) => next.add(id));
      else unit.ids.forEach((id) => next.delete(id));
      store.select(next, inside);
    } else if (!was) store.select(unit.ids, within);
    if (isArrow(item) && state().selected.size === 1 && state().selected.has(item.id)) {
      const line = pressLine(item, start);
      if (line) return line;
    }
    const drag = moving(keys.altKey);
    return {
      ...drag,
      done: (at, far, last) => {
        if (!far && was && !keys.shiftKey) {
          // A click in the shape that is selected already goes to a cell.
          if (hasGrid(item) && selected.size === 1)
            return commands.type(item.id, null, nearestCell(item, start), Infinity);
          // A click on one of several selects only that one.
          store.select(unit.ids, within);
        }
        drag.done(at, far, last);
      },
    };

    function moving(copy: boolean): Drag {
      let base = drawing;
      let ids = withInside(drawing, state().selected);
      let chosen = state().selected;
      if (copy) {
        const part = drawing.items.filter(({ id }) => ids.has(id));
        const copies = placed(part, { by: 0 });
        base = added(drawing, ...copies);
        const twin = new Map(part.map(({ id }, i) => [id, copies[i]!.id]));
        ids = new Set(copies.map(({ id }) => id));
        chosen = new Set([...chosen].flatMap((id) => twin.get(id) ?? []));
      }
      const shapes = new Set(
        base.items.filter((one) => isShape(one) && ids.has(one.id)).map(({ id }) => id),
      );
      const box = boxOfItems(base, shapes.size ? shapes : ids);
      const rest = others(base, ids);
      return {
        move: (at, now) => {
          if (!box) return;
          let by = { x: at.x - start.x, y: at.y - start.y };
          if (now.shiftKey)
            by =
              Math.abs(by.x) > Math.abs(by.y) ? { x: by.x, y: 0 } : { x: 0, y: by.y };
          const to = free(now) ? { by, guides: [] } : snapped(box, by, rest, near());
          store.preview(moved(base, ids, to.by), {
            guides: to.guides,
            selected: chosen,
          });
        },
        done: () => store.finish(),
      };
    }
  }

  /** Dragging a line that is held by its shapes bends it. */
  function pressLine(arrow: Arrow, start: Point): Drag | null {
    const { drawing } = state();
    const drawn = drawnArrow(arrow, shapesOf(drawing));
    const { label } = drawn;
    if (
      arrow.text.length &&
      start.x >= label.x &&
      start.x <= label.x + label.width &&
      start.y >= label.y &&
      start.y <= label.y + label.height
    )
      return moveLabel(arrow);
    if (!onShape(arrow.from) && !onShape(arrow.to)) return null;
    const message = isMessage(arrow, shapesOf(drawing));
    if (arrow.route === "corners") {
      const inner = drawn.tracks.map((_, i) =>
        distanceTo(start, drawn.corners[i]!, drawn.corners[i + 1]!),
      );
      const at = inner.indexOf(Math.min(...inner));
      if (at >= 0 && inner[at]! <= near()) return moveTrack(arrow, at);
      return message ? moveMessage(arrow, start) : still;
    }
    if (message && !arrow.through.length) return moveMessage(arrow, start);
    const points = [drawn.pieces[0]!.from, ...arrow.through, drawn.pieces.at(-1)!.to];
    const parts = drawn.pieces.map((_, i) => offLine(drawn.pieces[i]!, start));
    const at = parts.indexOf(Math.min(...parts));
    return points.length - 1 === drawn.pieces.length ? bend(arrow, at, true) : still;
  }
  /** Moves a message up or down its lifelines. */
  function moveMessage(arrow: Arrow, start: Point): Drag {
    const { drawing } = state();
    return {
      move: (at, keys) => {
        const by = free(keys) ? at.y - start.y : toGrid(at.y - start.y);
        store.preview(
          changed(drawing, new Set([arrow.id]), () => later(drawing, arrow, by)),
        );
      },
      done: () => store.finish(),
    };
  }
  const still: Drag = { move: () => {}, done: () => store.finish() };

  /** Pressing on the empty sheet. */
  function select(start: Point, keys: Keys): Drag {
    const { drawing, selected } = state();
    const kept = keys.shiftKey ? selected : new Set<string>();
    if (!keys.shiftKey) store.select([]);
    return {
      move: (at) => {
        const marquee = boxFrom(start, at);
        const found = itemsIn(drawing, marquee).flatMap(
          (id) => unitOf(drawing, id, null).ids,
        );
        store.select([...kept, ...found]);
        setHint({ marquee });
      },
      done: () => setHint({}),
      cancel: () => {
        store.select(selected);
        setHint({});
      },
    };
  }

  /* ---------- Resizing ---------- */

  function resize([dx, dy]: Corner, start: Point): Drag {
    const { drawing, selected } = state();
    const from = boxOfItems(drawing, selected);
    const rest = others(drawing, selected);
    const [only] = store.selection;
    const single = selected.size === 1 && only && isShape(only) ? only : null;
    if (!from) return still;
    const corner = {
      x: from.x + (dx > 0 ? from.width : 0),
      y: from.y + (dy > 0 ? from.height : 0),
    };
    return {
      move: (at, keys) => {
        const raw = { x: corner.x + at.x - start.x, y: corner.y + at.y - start.y };
        const { point, guides } = free(keys)
          ? { point: raw, guides: [] }
          : snappedPoint(raw, rest, near());
        const least = 4;
        let width = dx
          ? Math.max(least, (point.x - from.x) * dx + (dx < 0 ? from.width : 0))
          : from.width;
        let height = dy
          ? Math.max(least, (point.y - from.y) * dy + (dy < 0 ? from.height : 0))
          : from.height;
        if ((keys.shiftKey || (single && isPicture(single))) && dx && dy) {
          const by = Math.max(width / from.width, height / from.height);
          [width, height] = [from.width * by, from.height * by];
        }
        const boxOf = (w: number, h: number): Box => ({
          x: dx < 0 ? from.x + from.width - w : from.x,
          y: dy < 0 ? from.y + from.height - h : from.y,
          width: w,
          height: h,
        });
        let next = resized(drawing, selected, from, boxOf(width, height));
        const now = single && next.items.find(({ id }) => id === single.id);
        // It stays as large as its text needs, with the other side where it was.
        if (now && isShape(now) && (now.height !== height || now.width !== width)) {
          const box = boxOf(Math.max(now.width, width), now.height);
          next = changed(next, selected, (item) => ({ ...item, x: box.x, y: box.y }));
        }
        store.preview(single ? keptLevels(drawing, next) : next, {
          guides: guides.filter(({ axis }) => (axis === "x" ? dx : dy)),
        });
      },
      done: () => store.finish(),
    };
  }

  /* ---------- Rows and columns ---------- */

  /** Drags the line before a row or column. */
  function moveLine(shape: Gridded, axis: Axis, line: number): Drag {
    const { drawing } = state();
    return {
      move: (at, keys) => {
        const place = axis === "row" ? at.y : at.x;
        const next = withLineAt(shape, axis, line, free(keys) ? place : toGrid(place));
        store.preview(
          regridded(drawing, shape, { shape: next, now: (old) => old }, axis),
        );
      },
      done: () => store.finish(),
    };
  }

  /** Drags a row or column to another place. A click opens its menu. */
  function reorder(
    { id }: Gridded,
    axis: Axis,
    index: number,
    click: () => void,
  ): Drag {
    commands.doneTyping();
    const { drawing } = state();
    const shape = drawing.items.find((item) => item.id === id);
    if (!shape || !hasGrid(shape)) return still;
    const ends = linesOf(shape)[axis === "row" ? "down" : "across"].slice(1);
    return {
      move: (at) => {
        const over = ends.findIndex((end) => (axis === "row" ? at.y : at.x) < end);
        const last = ends.length - 1;
        const to = Math.max(firstOf(shape, axis), over < 0 ? last : over);
        const next = reordered(shape, axis, index, to);
        store.preview(regridded(drawing, shape, next, axis));
        setHint({ moving: boxOfTrack(next.shape, axis, to) });
      },
      done: (_, far) => {
        setHint({});
        store.finish();
        if (!far) click();
      },
      cancel: () => {
        setHint({});
        store.cancel();
      },
    };
  }

  /* ---------- Labels ---------- */

  /** What of a label is under a point, on the one picture that is selected. */
  function labelUnder(at: Point) {
    const [item, more] = store.selection;
    const found = item && !more && isPicture(item) ? labelAt(item, at, near()) : null;
    return found && { ...found, shape: item as PictureShape };
  }

  /** Drags the spot of a label, or its words along the picture. A click selects it. */
  function label(
    { shape, index, part }: NonNullable<ReturnType<typeof labelUnder>>,
    start: Point,
  ): Drag {
    const { drawing } = state();
    store.set({ label: index });
    const { view, labels } = labelsOf(shape);
    const { spot, words } = labels.find((one) => one.index === index)!;
    const show = (next: PictureShape) =>
      store.preview(changed(drawing, new Set([shape.id]), () => next));
    return {
      move: (at) => {
        const by = { x: at.x - start.x, y: at.y - start.y };
        if (part === "spot") {
          const to = spotAt(shape, { x: spot.x + by.x, y: spot.y + by.y });
          show(withLabel(shape, index, (one) => ({ ...one, ...to })));
        } else if (view === "lines") {
          const center = middle(words);
          let y = center.y + by.y;
          // A line that is almost level becomes level.
          if (Math.abs(y - spot.y) < near()) y = spot.y;
          const to = placeBeside(shape, { x: center.x + by.x, y }, words);
          show(withLabel(shape, index, (one) => ({ ...one, to })));
        }
      },
      done: () => store.finish(),
    };
  }

  /** The label tool pressed on the picture: the label is where it is let go. */
  function labelSpot(): Drag {
    return { move: () => {}, done: (at) => commands.addLabel(at) };
  }

  /* ---------- Cropping ---------- */

  /** Drags a corner or a side of the frame; without one, the picture under it. */
  function crop(shape: PictureShape, corner: Corner | null, start: Point): Drag {
    const { drawing } = state();
    const rest = others(drawing, new Set([shape.id]));
    const show = (next: PictureShape, guides: readonly Guide[] = []) =>
      store.preview(
        changed(state().drawing, new Set([shape.id]), () => next),
        { guides },
      );
    // It isn't done with the drag: the frame stays until someone says so.
    const drag = { done: () => store.set({ guides: [] }), cancel: () => show(shape) };
    if (!corner)
      return {
        ...drag,
        move: (at) => show(dragUnder(shape, { x: at.x - start.x, y: at.y - start.y })),
      };
    const [dx, dy] = corner;
    const from = {
      x: shape.x + (dx > 0 ? shape.width : 0),
      y: shape.y + (dy > 0 ? shape.height : 0),
    };
    return {
      ...drag,
      move: (at, keys) => {
        const raw = { x: from.x + at.x - start.x, y: from.y + at.y - start.y };
        const { point, guides } = free(keys)
          ? { point: raw, guides: [] }
          : snappedPoint(raw, rest, near());
        const by = { x: point.x - from.x, y: point.y - from.y };
        show(
          dragFrame(shape, corner, by, keys.shiftKey),
          guides.filter(({ axis }) => (axis === "x" ? dx : dy)),
        );
      },
    };
  }

  /* ---------- Drawing ---------- */

  function draw(kind: DrawnKind, start: Point, keys: Keys): Drag {
    const { drawing } = state();
    const rest = others(drawing, new Set());
    const first = free(keys) ? start : snappedPoint(start, rest, near()).point;
    const shape = newShape(kind, { ...first, width: 1, height: 1 });
    return {
      move: (at, now) => {
        const { point, guides } = free(now)
          ? { point: at, guides: [] }
          : snappedPoint(at, rest, near());
        let box = boxFrom(first, point);
        if (now.shiftKey) {
          const side = Math.max(box.width, box.height);
          box = {
            x: point.x < first.x ? first.x - side : first.x,
            y: point.y < first.y ? first.y - side : first.y,
            width: side,
            height: side,
          };
        }
        const next = {
          ...(shape.grid ? fitted(newShape(kind, box)) : { ...shape, ...box }),
          id: shape.id,
          ...(kind === "text" ? { wraps: true } : {}),
        };
        store.preview(box.width && box.height ? added(drawing, next) : drawing, {
          guides,
          selected: new Set([shape.id]),
        });
      },
      done: (_, far) => {
        const made = state().drawing.items.find(({ id }) => id === shape.id);
        if (!far || !made) {
          const [width, height] = SIZES[kind];
          const text = kind === "text";
          const box = {
            x: text ? start.x : toGrid(start.x - width / 2),
            y: text ? start.y - height / 2 : toGrid(start.y - height / 2),
            width,
            height,
          };
          store.preview(added(drawing, { ...newShape(kind, box), id: shape.id }), {
            selected: new Set([shape.id]),
          });
        }
        store.set({ tool: "select", guides: [] });
        // Typing goes on in the same step: a text without words was never there.
        if (kind === "text") commands.type(shape.id);
        else store.finish();
      },
      cancel: () => store.cancel(),
    };
  }

  /** A text where someone double-clicked. */
  function write(at: Point) {
    const drag = draw("text", at, {
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
    });
    drag.done(at, false, {
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
    });
  }

  /* ---------- Arrows ---------- */

  /**
   * What an arrow's end holds on to at a point: a place on a shape, a shape, or the sheet.
   * `level` is how high the other end is: a message between lifelines goes straight.
   */
  function endAt(
    drawing: Drawing,
    at: Point,
    from: string | null,
    keys: Keys,
    level: number | null = null,
  ): End {
    const hold = HOLD / viewport.latest.current.k;
    const shape = free(keys) ? null : shapeAt(drawing, at, hold);
    if (!shape) return free(keys) ? at : snappedPoint(at, [], near()).point;
    if (shape.kind === "lifeline" && at.y > shape.y + LIFE) {
      const same = level !== null && shape.id !== from && Math.abs(level - at.y) < hold;
      const y = same ? level : toGrid(at.y);
      const part = (y - shape.y) / shape.height;
      return {
        shape: shape.id,
        side: at.x < shape.x + shape.width / 2 ? "left" : "right",
        at: Math.min(1, Math.max(LIFE / shape.height, part)),
      };
    }
    if (shape.kind === "entity") {
      const inside = Math.min(shape.x + shape.width, Math.max(shape.x, at.x));
      const cell = cellAt(shape as Gridded, { x: inside, y: at.y });
      if (cell && cell.row >= 0) {
        const side =
          at.x < shape.x + hold
            ? "left"
            : at.x > shape.x + shape.width - hold
              ? "right"
              : undefined;
        return { shape: shape.id, row: cell.row, ...(side ? { side } : {}) };
      }
    }
    const places = SIDES.map((side) => {
      const level = isLevel(side);
      const length = level ? shape.height : shape.width;
      const along = level
        ? (at.y - shape.y) / shape.height
        : (at.x - shape.x) / shape.width;
      const middle = Math.abs(along - 0.5) * length < hold;
      const part = middle
        ? 0.5
        : Math.min(0.95, Math.max(0.05, Math.round(along * 20) / 20));
      return { side, part, off: distance(onSide(shape, side, part), at) };
    }).sort((a, b) => a.off - b.off);
    const [{ side, part, off }] = places as [(typeof places)[0]];
    if (off <= hold || shape.id === from)
      return { shape: shape.id, side, ...(part === 0.5 ? {} : { at: part }) };
    return { shape: shape.id };
  }

  /** Draws an arrow from a place. From a dot beside a shape, letting go on the sheet adds one. */
  function connect(from: End, start: Point, source: Shape | null = null): Drag {
    const { drawing, arrow: style } = state();
    const arrow = newArrow(from, start, style);
    let to: End = start;
    let ghost: Shape | null = null;
    const own = onShape(from) ? from.shape : null;
    const level = levelOf(drawing, from);
    const show = (at: Point) => {
      const next = { ...arrow, to };
      const shapes = shapesOf(drawing);
      ghost = null;
      if (source && !onShape(to) && distance(start, at) > 30) {
        const [, side] = routed(next, shapes).sides;
        const [width, height] = sizeAfter(source);
        const out = OUT[side ?? "left"];
        ghost = shapeLike(source, {
          x: to.x - width / 2 - (out.x * width) / 2,
          y: to.y - height / 2 - (out.y * height) / 2,
          width,
          height,
        });
      }
      store.preview(added(drawing, next), { selected: new Set([arrow.id]) });
      setHint({
        ...(onShape(to)
          ? { target: to.shape, row: to.row, tip: { kind: "connect", at } }
          : {}),
        ...(ghost ? { ghost, tip: { kind: "add", at } } : {}),
      });
    };
    return {
      move: (at, keys) => {
        to = endAt(drawing, at, own, keys, level);
        show(at);
      },
      done: (_, far) => {
        setHint({});
        if (!far) {
          store.cancel();
          if (source && onShape(from) && from.side) commands.extend(source, from.side);
          return;
        }
        store.set({ tool: "select" });
        if (ghost) {
          const shape = ghost;
          const next = { ...arrow, to: { shape: shape.id } };
          const shapes = new Map(shapesOf(drawing)).set(shape.id, shape);
          store.preview(added(drawing, loosened(next, shapes), shape), {
            selected: new Set([shape.id]),
          });
        } else
          store.preview(added(drawing, loosened({ ...arrow, to }, shapesOf(drawing))));
        store.finish();
      },
      cancel: () => {
        setHint({});
        store.cancel();
      },
    };
  }

  /** Takes an end of an arrow somewhere else. */
  function reconnect(arrow: Arrow, which: "from" | "to"): Drag {
    const { drawing } = state();
    const other = arrow[which === "from" ? "to" : "from"];
    const level = levelOf(drawing, other);
    return {
      move: (at, keys) => {
        const own = onShape(other) ? other.shape : null;
        const end = endAt(drawing, at, own, keys, level);
        store.preview(
          changed(drawing, new Set([arrow.id]), () => ({
            ...arrow,
            [which]: end,
            tracks: [],
          })),
        );
        setHint(
          onShape(end)
            ? { target: end.shape, row: end.row, tip: { kind: "connect", at } }
            : {},
        );
      },
      done: () => {
        setHint({});
        store.finish();
      },
      cancel: () => {
        setHint({});
        store.cancel();
      },
    };
  }

  /** Moves an inner part of a line with corners. Its ends then keep their sides. */
  function moveTrack(arrow: Arrow, index: number): Drag {
    const { drawing } = state();
    const { tracks, sides } = routed(arrow, shapesOf(drawing));
    const hold = (end: End, side: Side | null): End =>
      side && onShape(end) ? { ...end, side } : end;
    const level = isLevel(sides[0] ?? "right") === (index % 2 === 0);
    const rest = others(drawing, new Set());
    return {
      move: (at, keys) => {
        const { point, guides } = free(keys)
          ? { point: at, guides: [] }
          : snappedPoint(at, rest, near());
        const place = level ? point.x : point.y;
        store.preview(
          changed(drawing, new Set([arrow.id]), () => ({
            ...arrow,
            from: hold(arrow.from, sides[0]),
            to: hold(arrow.to, sides[1]),
            tracks: tracks.map((track, i) => (i === index ? place : track)),
          })),
          { guides: guides.filter(({ axis }) => (axis === "x") === level) },
        );
      },
      done: () => store.finish(),
    };
  }

  /** Moves a place a straight or curved line passes, or adds one. */
  function bend(arrow: Arrow, index: number, add: boolean): Drag {
    const { drawing } = state();
    const shapes = shapesOf(drawing);
    const ids = new Set([arrow.id]);
    const withPoint = (at: Point) => {
      const through = [...arrow.through];
      through.splice(index, add ? 0 : 1, at);
      return through;
    };
    let last: Point | null = null;
    return {
      move: (at, keys) => {
        last = free(keys) ? at : snappedPoint(at, [], near()).point;
        const through = withPoint(last);
        store.preview(changed(drawing, ids, () => ({ ...arrow, through })));
      },
      done: () => {
        // Dropped on the line between its neighbors, it bends nothing: it goes.
        if (last) {
          const without = {
            ...arrow,
            through: withPoint(last).filter((_, i) => i !== index),
          };
          const { pieces } = routed({ ...without, route: "straight" }, shapes);
          const part = pieces[index];
          if (part && distanceTo(last, part.from, part.to) < near())
            store.preview(changed(drawing, ids, () => without));
        }
        store.finish();
      },
    };
  }

  function moveLabel(arrow: Arrow): Drag {
    const { drawing } = state();
    const { pieces } = drawnArrow(arrow, shapesOf(drawing));
    const length = lengthOfAll(pieces);
    return {
      move: (at) => {
        const part = length ? nearestLength(pieces, at) / length : 0.5;
        // In the middle is where most labels go.
        const labelAt =
          Math.abs(part - 0.5) * length < near()
            ? 0.5
            : Math.min(0.95, Math.max(0.05, part));
        store.preview(
          changed(drawing, new Set([arrow.id]), () => ({ ...arrow, labelAt })),
        );
      },
      done: () => store.finish(),
    };
  }

  return {
    press,
    select,
    resize,
    label,
    labelSpot,
    labelUnder,
    crop,
    draw,
    moveLine,
    reorder,
    write,
    connect,
    reconnect,
    moveTrack,
    bend,
    cancel: () => store.cancel(),
    /** The arrow tool pressed on the sheet. */
    arrow: (at: Point, keys: Keys) =>
      connect(endAt(state().drawing, at, null, keys), at),
    /** What is under a point. */
    under: (at: Point) => itemAt(state().drawing, at, near()),
    target: (at: Point) =>
      shapeAt(state().drawing, at, HOLD / viewport.latest.current.k),
  };
}
export type Gestures = ReturnType<typeof gesturesOf>;

/** How high an arrow's end is, when it is at a place that stays there. */
function levelOf(drawing: Drawing, end: End): number | null {
  if (!onShape(end)) return end.y;
  const shape = shapesOf(drawing).get(end.shape);
  return shape && end.side ? onSide(shape, end.side, end.at).y : null;
}

/** The box of a whole row or column. */
const boxOfTrack = (shape: Gridded, axis: Axis, index: number): Box => {
  const { x, y, width, height } = shape;
  const cell = boxOfCell(
    shape,
    axis === "row" ? { row: index, column: 0 } : { row: 0, column: index },
  );
  return axis === "row"
    ? { x, y: cell.y, width, height: cell.height }
    : { x: cell.x, y: cell.y, width: cell.width, height: y + height - cell.y };
};

const boxFrom = (a: Point, b: Point): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

/** How far a point is from one part of a line. */
const offLine = (piece: Parameters<typeof lengthOfAll>[0][number], at: Point) => {
  const pieces = [piece];
  const place = pointAt(pieces, nearestLength(pieces, at));
  return distance(place, at);
};
