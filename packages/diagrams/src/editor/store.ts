import {
  isArrow,
  newArrow,
  type Arrow,
  type Color,
  type Drawing,
  type Item,
  type Shape,
  type ShapeKind,
} from "../model";
import { fitted } from "../shapes";
import { changed, only, type Ids } from "./arrange";
import type { Guide } from "./snap";

export type Tool = "select" | "hand" | "arrow" | ShapeKind;

/** What the next arrow looks like: the last one chosen. */
export type ArrowStyle = Pick<Arrow, "route" | "startHead" | "endHead">;

interface Step {
  drawing: Drawing;
  selected: Ids;
}

export interface EditorState extends Step {
  tool: Tool;
  /** The item whose text is being typed. */
  editing: string | null;
  /** The key that started the typing: it replaces the text that was there. */
  first: string | null;
  /** The group someone opened with a double-click. */
  inside: string | null;
  guides: readonly Guide[];
  arrow: ArrowStyle;
  /** The shape the "more shapes" button shows. */
  more: ShapeKind;
  mayUndo: boolean;
  mayRedo: boolean;
}

const MOST_STEPS = 200;
/** Presses of an arrow key this shortly after each other are one step to undo. */
const TOGETHER_MS = 800;
const NONE: Ids = new Set();

/**
 * An open drawing: what is drawn and selected, and every step back. A drag or typing shows its
 * changes with `preview`, and becomes one step when it is done.
 */
export class DrawingStore {
  #state: EditorState;
  #undo: Step[] = [];
  #redo: Step[] = [];
  /** How it was before the change that is going on. */
  #before: Step | null = null;
  #last = { key: "", at: 0 };
  readonly #listeners = new Set<() => void>();
  readonly #steps = new Set<(drawing: Drawing) => void>();

  constructor(drawing: Drawing) {
    const { route, startHead, endHead } = newArrow({ x: 0, y: 0 }, { x: 0, y: 0 });
    this.#state = {
      drawing,
      selected: NONE,
      tool: "select",
      editing: null,
      first: null,
      inside: null,
      guides: [],
      arrow: { route, startHead, endHead },
      more: "hexagon",
      mayUndo: false,
      mayRedo: false,
    };
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
  /** Listens for each step, also a step back; not for what a drag shows on its way. */
  onStep(listener: (drawing: Drawing) => void) {
    this.#steps.add(listener);
    return () => {
      this.#steps.delete(listener);
    };
  }
  #stepped(drawing: Drawing) {
    this.#steps.forEach((listener) => listener(drawing));
  }
  readonly get = (): EditorState => this.#state;

  set(next: Partial<EditorState>) {
    this.#state = {
      ...this.#state,
      ...next,
      mayUndo: this.#undo.length > 0,
      mayRedo: this.#redo.length > 0,
    };
    this.#listeners.forEach((listener) => listener());
  }

  get selection(): Item[] {
    return only(this.#state.drawing, this.#state.selected);
  }

  select(ids: Iterable<string>, inside: string | null = null) {
    this.set({ selected: new Set(ids), inside });
  }

  /* ---------- Changing the drawing ---------- */

  /** A change that is a step by itself. With a `key`, it joins the last one with the same key. */
  change(drawing: Drawing, more: Partial<EditorState> = {}, key = "") {
    this.finish();
    const { drawing: old, selected } = this.#state;
    if (drawing === old) return this.set(more);
    const now = Date.now();
    const joins =
      key !== "" && key === this.#last.key && now - this.#last.at < TOGETHER_MS;
    if (!joins) this.#push({ drawing: old, selected });
    this.#last = { key, at: now };
    this.#redo = [];
    this.set({ drawing, ...more });
    this.#stepped(drawing);
  }

  #push(step: Step) {
    this.#undo.push(step);
    if (this.#undo.length > MOST_STEPS) this.#undo.shift();
  }

  /** Shows a change that is still going on, such as a drag. */
  preview(drawing: Drawing, more: Partial<EditorState> = {}) {
    const { drawing: old, selected } = this.#state;
    this.#before ??= { drawing: old, selected };
    this.set({ drawing, ...more });
  }
  /** Makes what `preview` showed a step. */
  finish() {
    const before = this.#before;
    this.#before = null;
    if (!before) return;
    const { drawing } = this.#state;
    if (before.drawing === drawing) return this.set({ guides: [] });
    this.#push(before);
    this.#last = { key: "", at: 0 };
    this.#redo = [];
    this.set({ guides: [] });
    this.#stepped(drawing);
  }
  /** Puts back how it was before `preview`. */
  cancel() {
    const before = this.#before;
    this.#before = null;
    this.set({ ...before, guides: [] });
  }

  readonly undo = () => this.#step(this.#undo, this.#redo);
  readonly redo = () => this.#step(this.#redo, this.#undo);
  #step(from: Step[], to: Step[]) {
    this.finish();
    const step = from.pop();
    if (!step) return;
    const { drawing, selected } = this.#state;
    to.push({ drawing, selected });
    this.#last = { key: "", at: 0 };
    this.set({ ...step, editing: null, inside: null, guides: [] });
    this.#stepped(step.drawing);
  }

  /* ---------- Style ---------- */

  /** Gives what is selected a style. Fields an item doesn't have are left out. */
  style({ route, startHead, endHead, align, ...both }: Style, key = "") {
    const own = given({ route, startHead, endHead });
    const { drawing, selected, arrow } = this.#state;
    const next = changed(drawing, selected, (item) => {
      if (!isArrow(item)) return fitted({ ...item, ...both, ...given({ align }) });
      return {
        ...item,
        ...both,
        ...own,
        // The places it went through belong to its old route.
        ...(route && route !== item.route
          ? { tracks: [], through: route === "corners" ? [] : item.through }
          : {}),
      };
    });
    this.change(next, { arrow: { ...arrow, ...own } }, key);
  }
}

export type Style = Partial<
  Pick<Item, "color" | "lineWidth" | "lineStyle" | "font" | "size" | "text"> &
    ArrowStyle &
    Pick<Shape, "align">
> & { color?: Color };

const given = <T extends object>(fields: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
