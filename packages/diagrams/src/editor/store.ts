import type { Cell } from "../grid";
import {
  hasGrid,
  isArrow,
  newArrow,
  type Arrow,
  type Color,
  type Drawing,
  type Item,
  type Run,
  type Shape,
  type DrawnKind,
} from "../model";
import type { PictureProblem } from "../pixels";
import { fitted } from "../shapes";
import type { Way } from "../tidy";
import { changed, only, type Ids } from "./arrange";
import type { Guide } from "./snap";

/** With `label`, a click on the picture that is selected puts a label there. */
export type Tool = "select" | "hand" | "arrow" | "label" | DrawnKind;

/** What the next arrow looks like: the last one chosen. */
export type ArrowStyle = Pick<Arrow, "route" | "startHead" | "endHead"> &
  Partial<Pick<Arrow, "lineStyle">>;

interface Step {
  drawing: Drawing;
  selected: Ids;
}

/** A formula being typed in the field below its item. */
export interface OpenFormula {
  id: string;
  /** The text around it. */
  before: readonly Run[];
  after: readonly Run[];
  /** What is in the field. The drawing shows the last of it that can be set. */
  tex: string;
  /** It was opened while its text was typed, which goes on after it. */
  typing: boolean;
}

/** What "Tidy up" did last. */
export interface Tidying {
  before: Drawing;
  after: Drawing;
  /** The shapes it was for, or null for all of them. */
  ids: Ids | null;
  /** What was selected then. */
  selected: Ids;
  way: Way | null;
}

/** What the editor says over the sheet about files that were added. */
export type Notice =
  | { is: "adding" }
  | {
      is: "problem";
      reason: PictureProblem["reason"];
      /** The file's name, when only one couldn't be added. */
      name: string | null;
    };

export interface EditorState extends Step {
  tool: Tool;
  /** The item whose text is being typed. */
  editing: string | null;
  /** The cell that is typed in, in a shape with rows and columns. */
  cell: Cell | null;
  /** Counts each time typing starts, so the field starts again with it. */
  typings: number;
  /** The key that started the typing: it replaces the text that was there. */
  first: string | null;
  /**
   * Typing starts after this many formulas, where one was just made. Null selects all, and
   * `Infinity` starts at the end.
   */
  after: number | null;
  formula: OpenFormula | null;
  /**
   * Which label is selected, on the one picture that is. What is typed or styled is then its words,
   * and else the item's own.
   */
  label: number | null;
  /** The picture that is being cropped. */
  crop: string | null;
  /** The group someone opened with a double-click. */
  inside: string | null;
  guides: readonly Guide[];
  arrow: ArrowStyle;
  /** The shape the "more shapes" button shows. */
  more: DrawnKind;
  notice: Notice | null;
  tidy: Tidying | null;
  mayUndo: boolean;
  mayRedo: boolean;
}

/** Whether nothing was done since "Tidy up", so its bar shows. */
export const mayStillTidy = ({ tidy, drawing, selected, editing, tool }: EditorState) =>
  tidy !== null &&
  tidy.after === drawing &&
  tidy.selected === selected &&
  editing === null &&
  tool === "select";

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
      cell: null,
      typings: 0,
      first: null,
      after: null,
      formula: null,
      label: null,
      crop: null,
      inside: null,
      guides: [],
      arrow: { route, startHead, endHead },
      more: "hexagon",
      notice: null,
      tidy: null,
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
      // A label belongs to what was selected.
      ...("selected" in next ? { label: null } : {}),
      ...next,
      mayUndo: this.#undo.length > 0,
      mayRedo: this.#redo.length > 0,
    };
    if (this.#state.editing === null && !this.#state.formula) this.#state.cell = null;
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
  /** The drawing before the change that is going on. */
  get before(): Drawing {
    return this.#before?.drawing ?? this.#state.drawing;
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
    this.set({
      ...step,
      editing: null,
      formula: null,
      crop: null,
      inside: null,
      guides: [],
    });
    this.#stepped(step.drawing);
  }

  /* ---------- Style ---------- */

  /** Gives what is selected a style. Fields an item doesn't have are left out. */
  style({ route, startHead, endHead, align, ...both }: Style, key = "") {
    const own = given({ route, startHead, endHead });
    const { drawing, selected, arrow, cell } = this.#state;
    const next = changed(drawing, selected, (item) => {
      if (hasGrid(item)) {
        const aligns = item.grid.aligns.map((old, column) =>
          align && (!cell || cell.column === column) ? align : old,
        );
        return fitted({ ...item, ...both, grid: { ...item.grid, aligns } });
      }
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
