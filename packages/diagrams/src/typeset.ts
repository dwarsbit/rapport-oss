import { liteAdaptor, type LiteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import type { LiteElement, LiteNode } from "mathjax-full/js/adaptors/lite/Element.js";
import { HTMLDocument } from "mathjax-full/js/handlers/html/HTMLDocument.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import "mathjax-full/js/input/tex/ams/AmsConfiguration.js";
import "mathjax-full/js/input/tex/base/BaseConfiguration.js";
import "mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js";
import "mathjax-full/js/input/tex/braket/BraketConfiguration.js";
import "mathjax-full/js/input/tex/configmacros/ConfigMacrosConfiguration.js";
import "mathjax-full/js/input/tex/mathtools/MathtoolsConfiguration.js";
import "mathjax-full/js/input/tex/mhchem/MhchemConfiguration.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import type { Formula } from "./formula";
import type { Step } from "./geometry";
import { addLetters, type Letters } from "./letters";
import letters from "./letters.json";

/**
 * Sets formulas with MathJax and makes one outline of each, so every picture we make can draw them
 * as it draws a shape. Loaded by formula.ts when a formula is first needed.
 */

export type Typeset = (tex: string) => Formula | null;

/** MathJax's letters are smaller than those of our fonts at the same size. */
const LARGER = 1.12;
/** Wider or higher than this many letters is a mistake, not a formula in a label. */
const MOST = 200;
/** Commands that define others would change every formula after this one. */
const DEFINES = /\\(Declare|newtag|renewtag|usetag|mathtoolsset)/;
/** How thick MathJax's own style sheet makes lines in tables. */
const RULE = 70;

/** As in SVG: x and y become ax + cy + e and bx + dy + f. */
type Matrix = readonly [number, number, number, number, number, number];
const SAME: Matrix = [1, 0, 0, 1, 0, 0];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
function matrixOf(transform: string): Matrix {
  let m = SAME;
  for (const [, name, list] of transform.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const [a = 0, b] = numbersIn(list!);
    if (name === "translate") m = times(m, [1, 0, 0, 1, a, b ?? 0]);
    else if (name === "scale") m = times(m, [a, 0, 0, b ?? a, 0, 0]);
    else throw new CantDraw(name);
  }
  return m;
}

const numbersIn = (list: string) => (list.match(/-?\d*\.?\d+/g) ?? []).map(Number);

type Place = readonly [number, number];

/** Something in MathJax's picture that isn't an outline, such as a letter its fonts don't have. */
class CantDraw extends Error {}

/** Changes every place on a path. */
const mapped = (steps: readonly Step[], to: (x: number, y: number) => Place): Step[] =>
  steps.map(([name, ...rest]) => {
    const numbers = rest as number[];
    const places = [];
    for (let i = 0; i < numbers.length; i += 2)
      places.push(...to(numbers[i]!, numbers[i + 1]!));
    return [name, ...places] as unknown as Step;
  });
const through = (steps: readonly Step[], m: Matrix): Step[] =>
  mapped(steps, (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);

/** The path of a letter, with its curves as ours are. */
function pathOf(data: string): Step[] {
  const steps: Step[] = [];
  let [x, y] = [0, 0];
  /** The handle of the last curve, which the next one goes on from. */
  let handle: Place | null = null;
  for (const [, name, list] of data.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = numbersIn(list!);
    let next: Place | null = null;
    if (name === "Z") steps.push(["Z"]);
    else if (name === "M" || name === "L") {
      [x, y] = [n[0]!, n[1]!];
      steps.push([name, x, y]);
    } else if (name === "H" || name === "V") {
      if (name === "H") x = n[0]!;
      else y = n[0]!;
      steps.push(["L", x, y]);
    } else if (name === "Q" || name === "T") {
      if (name === "Q") next = [n[0]!, n[1]!];
      else next = handle ? [2 * x - handle[0], 2 * y - handle[1]] : [x, y];
      const [a, b] = next;
      const [ex, ey] = n.slice(-2) as [number, number];
      const third = (from: number, to: number) => from + ((to - from) * 2) / 3;
      steps.push(["C", third(x, a), third(y, b), third(ex, a), third(ey, b), ex, ey]);
      [x, y] = [ex, ey];
    } else if (name === "C") {
      for (let i = 0; i < n.length; i += 6)
        steps.push(["C", ...n.slice(i, i + 6)] as unknown as Step);
      [x, y] = n.slice(-2) as [number, number];
    } else throw new CantDraw(name);
    handle = next;
  }
  return steps;
}

/** A filled box. It goes around the way the letters do: where both cover a place, it stays filled. */
const box = (left: number, low: number, right: number, high: number): Step[] => [
  ["M", left, low],
  ["L", right, low],
  ["L", right, high],
  ["L", left, high],
  ["Z"],
];
/** A box's edge, `wide` thick. */
const edge = (left: number, low: number, right: number, high: number, wide: number) => {
  const half = wide / 2;
  return [
    ...box(left - half, low - half, right + half, high + half),
    ...box(right - half, low + half, left + half, high - half),
  ];
};

/** Everything in a part of the picture, as one path. */
function drawn(adaptor: LiteAdaptor, node: LiteNode): Step[] {
  const { kind } = node;
  // Titles and other words that aren't drawn.
  if (kind.startsWith("#")) return [];
  const element = node as LiteElement;
  const attribute = (name: string) =>
    adaptor.getAttribute(element, name) as string | undefined;
  const number = (name: string, usual = 0) => {
    const value = Number(attribute(name) ?? usual);
    if (!Number.isFinite(value)) throw new CantDraw(name);
    return value;
  };
  const inside = () =>
    adaptor.childNodes(element).flatMap((child) => drawn(adaptor, child as LiteNode));
  const own = matrixOf(attribute("transform") ?? "");
  switch (kind) {
    case "g":
      return through(inside(), own);
    case "path":
      return through(pathOf(attribute("d") ?? ""), own);
    case "rect": {
      const [x, y] = [number("x"), number("y")];
      const [right, high] = [x + number("width"), y + number("height")];
      const empty =
        attribute("fill") === "none" || attribute("data-frame") !== undefined;
      return through(
        empty
          ? edge(x, y, right, high, number("stroke-width", RULE))
          : box(x, y, right, high),
        own,
      );
    }
    case "line": {
      const [x1, y1, x2, y2] = [number("x1"), number("y1"), number("x2"), number("y2")];
      const half = RULE / 2;
      return through(
        y1 === y2
          ? box(Math.min(x1, x2), y1 - half, Math.max(x1, x2), y1 + half)
          : box(x1 - half, Math.min(y1, y2), x1 + half, Math.max(y1, y2)),
        own,
      );
    }
    case "svg": {
      // The straight middle of a long brace or bar: a letter pulled out, of which only a part shows.
      const [left, top, wide, high] = numbersIn(attribute("viewBox") ?? "") as [
        number,
        number,
        number,
        number,
      ];
      if (!wide || !high) return [];
      const within = (value: number, from: number, length: number) =>
        Math.min(from + length, Math.max(from, value));
      const part = mapped(inside(), (x, y) => [
        within(x, left, wide),
        within(y, top, high),
      ]);
      const [a, d] = [number("width") / wide, number("height") / high];
      return through(part, [a, 0, 0, d, number("x") - left * a, number("y") - top * d]);
    }
    default:
      throw new CantDraw(kind);
  }
}

const written = (tex: string) =>
  tex
    // Pasted from a Mac, a letter and its accent can be two characters.
    .replace(/\p{L}\p{M}+/gu, (letter) => letter.normalize("NFC"))
    // MathJax sets a name with an accent in it as separate letters, with gaps between them.
    .replace(/(\\operatorname\*?)\{(\p{L}*[^\p{ASCII}]\p{L}*)\}/gu, "$1{\\text{$2}}");

export function typesetter(): Typeset {
  const adaptor = liteAdaptor();
  const input = new TeX<LiteElement, never, never>({
    // Without the packages that define commands or load others: a file can come from anyone.
    packages: [
      "base",
      "ams",
      "boldsymbol",
      "braket",
      "configmacros",
      "mathtools",
      "mhchem",
    ],
    macros: { bm: ["\\boldsymbol{#1}", 1] },
    formatError: (_: unknown, error: Error) => {
      throw error;
    },
  });
  const output = new SVG<LiteElement, never, never>({ fontCache: "none" });
  addLetters(output, letters as unknown as Letters);
  const page = new HTMLDocument(adaptor.parse("", "text/html"), adaptor as never, {
    InputJax: input,
    OutputJax: output,
  });
  return (tex) => {
    if (DEFINES.test(tex)) return null;
    try {
      input.reset();
      const holder = page.convert(written(tex), {
        display: false,
      }) as unknown as LiteElement;
      const picture = adaptor.firstChild(holder) as LiteElement;
      const [left, top, width, height] = numbersIn(
        adaptor.getAttribute(picture, "viewBox") as string,
      ) as [number, number, number, number];
      const k = LARGER / 1000;
      if (Math.max(width, height) * k > MOST) return null;
      const steps = adaptor
        .childNodes(picture)
        .flatMap((child) => drawn(adaptor, child as LiteNode));
      if (!steps.length) return null;
      return {
        path: through(steps, [k, 0, 0, k, -left * k, 0]),
        width: width * k,
        up: -top * k,
        down: (top + height) * k,
      };
    } catch {
      return null;
    }
  };
}
