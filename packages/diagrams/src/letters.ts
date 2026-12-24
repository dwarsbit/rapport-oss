import type { SVG } from "mathjax-full/js/output/svg.js";

/**
 * Letters with accents for MathJax, whose own fonts have none: “ö” is its “o” with its accent
 * above. Letters that aren't made that way, such as “ß” and “ç”, are in letters.json, which
 * scripts/letters.mjs writes.
 */

/** Its height, its depth, its width and its outline, as MathJax keeps them. */
type Letter = readonly [height: number, depth: number, width: number, outline: string];
export type Letters = Record<string, Record<string, Letter>>;

/** Grave, acute, circumflex, tilde, macron, breve, dot, two dots, ring and caron. */
const ACCENTS = /^[\u0300-\u0304\u0306-\u0308\u030a\u030c]$/;
/** Their caron is a small comma beside the letter. */
const BESIDE = /[ďľĽť]/;
/** Under an accent, these lose their own dot. */
const DOTLESS: Record<string, string> = { i: "ı", j: "ȷ" };

/** A letter and the accent above it, or null for a letter that isn't made that way. */
export function inParts(char: string): [letter: string, accent: string] | null {
  const [letter, accent, more] = char.normalize("NFD");
  if (!accent || more || !ACCENTS.test(accent) || BESIDE.test(char)) return null;
  return [DOTLESS[letter!] ?? letter!, accent];
}

/** How far slanted letters lean to the right, for each step up. */
const LEAN = 0.25;
/** How high a letter without a stem is, such as “x”. Accents are drawn to stand above it. */
const LOW = 0.431;

const STEPS = /([A-Z])([^A-Z]*)/g;
const numbersIn = (list: string) => (list.match(/-?\d*\.?\d+/g) ?? []).map(Number);
const isHeight = (step: string, i: number) =>
  step === "V" || (step !== "H" && i % 2 > 0);

function middleOf(outline: string): { x: number; y: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [, step, list] of `M${outline}`.matchAll(STEPS))
    numbersIn(list!).forEach((n, i) => (isHeight(step!, i) ? ys : xs).push(n));
  const middle = (all: number[]) => (Math.min(...all) + Math.max(...all)) / 2;
  return { x: middle(xs), y: middle(ys) };
}

const moved = (outline: string, right: number, up: number): string =>
  `M${outline}`.replace(
    STEPS,
    (_, step: string, list: string) =>
      step +
      numbersIn(list)
        .map((n, i) => Math.round(n + (isHeight(step, i) ? up : right)))
        .join(" "),
  );

/** Gives MathJax's fonts the letters that they don't have. */
export function addLetters(
  { font }: Pick<SVG<never, never, never>, "font">,
  own: Letters,
) {
  // Each looks for a letter in itself first, then in the plainer one it is made from.
  for (const name of [...Object.keys(own), "-tex-mathit", "sans-serif-bold-italic"]) {
    const { chars } = font.getVariant(name);
    const lean = name.includes("it") ? LEAN : 0;
    const add = (char: string, [height, depth, width, p]: Letter) => {
      chars[char.codePointAt(0)!] = [height, depth, width, { p }];
    };
    /** A letter of this font. Some are kept at another place, which its first place tells. */
    const find = (char: string) => {
      const found = chars[char.codePointAt(0)!];
      return found?.[3]?.smp ? chars[found[3].smp] : found;
    };
    for (const [char, letter] of Object.entries(own[name] ?? {})) add(char, letter);
    for (let code = 0xc0; code <= 0x17f; code++) {
      const char = String.fromCodePoint(code);
      const parts = inParts(char);
      if (!parts) continue;
      const [letter, accent] = parts.map(find);
      if (!letter?.[3]?.p || !accent?.[3]?.p) continue;
      const [height, depth, width] = letter;
      const up = Math.max(0, height - LOW);
      const middle = middleOf(accent[3].p);
      const above = middle.y + (up - LOW / 2) * 1000;
      const right = (width * 1000) / 2 + lean * above - middle.x;
      add(char, [
        accent[0] + up,
        depth,
        width,
        `${letter[3].p}Z${moved(accent[3].p, right, up * 1000)}`,
      ]);
    }
  }
}
