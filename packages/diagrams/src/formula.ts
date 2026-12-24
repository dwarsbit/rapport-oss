import type { Path, Step } from "./geometry";
import type { Typeset } from "./typeset";
import { textsOf, type Drawing, type Run } from "./model";

/** A formula as an outline, in parts of the text's size, its letters standing at 0, 0. */
export interface Formula {
  path: Path;
  width: number;
  /** How far it goes above and below where its letters stand. */
  up: number;
  down: number;
}

let typeset: Typeset | null = null;
let loading: Promise<void> | null = null;

/** Loads what sets formulas. It is large, so only a drawing or a person with a formula needs it. */
export function loadFormulas(): Promise<void> {
  loading ??= import("./typeset").then(
    (module) => {
      typeset = module.typesetter();
    },
    (error: unknown) => {
      // Offline for a moment isn't offline for good.
      loading = null;
      throw error;
    },
  );
  return loading;
}

/** The ones set last: a drawing asks for the same ones each time it is drawn. */
const known = new Map<string, Formula | null>();
const MOST_KNOWN = 500;

/** A formula set from its LaTeX. Null when it has a mistake, or isn't loaded yet. */
export function formulaOf(tex: string): Formula | null {
  if (!typeset) return null;
  let formula = known.get(tex);
  if (formula === undefined) {
    if (known.size >= MOST_KNOWN) known.delete(known.keys().next().value!);
    formula = typeset(tex);
    known.set(tex, formula);
  }
  return formula;
}

const inText = (text: readonly Run[]) => text.some(({ formula }) => formula);
export const hasFormulas = ({ items }: Drawing): boolean =>
  items.some((item) => textsOf(item).some(inText));

/**
 * Loads what a drawing needs to be drawn. Without it, on a lost connection, its formulas show as
 * their LaTeX, which is better than no drawing.
 */
export const readyFor = async (drawing: Drawing): Promise<void> => {
  if (hasFormulas(drawing)) await loadFormulas().catch(() => {});
};

/** The outline at a size and a place. */
export const placedPath = (
  { path }: Formula,
  size: number,
  { x, y }: { x: number; y: number },
): Path =>
  path.map(
    ([name, ...numbers]) =>
      [
        name,
        ...(numbers as number[]).map((n, i) => n * size + (i % 2 ? y : x)),
      ] as unknown as Step,
  );
