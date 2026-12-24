import { formulaOf, placedPath } from "../formula";
import { pathData } from "../geometry";
import {
  sameStyle,
  styleFields,
  textOf,
  tidyText,
  type Run,
  type TextStyle,
} from "../model";
import { FORMULA_ROOM } from "../text";

/** Text that is being typed: between our runs and the page's elements. */

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Lines on the page; a last empty line needs something in it to show. */
const linesOf = (text: string) => escape(text).replaceAll("\n", "<br>");

/** A formula between the letters: one thing, as large as the drawing shows it. */
export function formulaHtml(tex: string): string {
  const formula = formulaOf(tex);
  let shown = `<code>${escape(tex)}</code>`;
  if (formula) {
    const { width, up, down } = formula;
    // In thousandths, so rounding doesn't show.
    const outline = pathData(placedPath(formula, 1000, { x: 0, y: 0 }));
    const box = [0, -up, width, up + down].map((size) => Math.round(size * 1000));
    shown = `<svg viewBox="${box.join(" ")}" style="width:${width}em;height:${up + down}em;vertical-align:${-down}em;margin:${FORMULA_ROOM}em 0"><path d="${outline}"/></svg>`;
  }
  return `<span contenteditable="false" data-formula="${escape(tex)}">${shown}</span>`;
}

export function toHtml(runs: readonly Run[]): string {
  const html = runs
    .map(({ text, formula, bold, italic, small }) => {
      if (formula) return formulaHtml(formula);
      let part = linesOf(text);
      if (small) part = small === "up" ? `<sup>${part}</sup>` : `<sub>${part}</sub>`;
      if (italic) part = `<i>${part}</i>`;
      return bold ? `<b>${part}</b>` : part;
    })
    .join("");
  return runs.at(-1)?.text.endsWith("\n") ? `${html}<br>` : html;
}

/**
 * What was typed, with only the styles we have. Part of a text keeps the line break at its end:
 * there, it isn't the one that only holds the last line open.
 */
export function fromElement(root: Node, part = false): Run[] {
  const runs: Run[] = [];
  const walk = (node: Node, style: TextStyle) => {
    if (node.nodeType === 3) {
      // Browsers type a no-break space where one space would not show.
      runs.push({
        text: (node.nodeValue ?? "").replaceAll("\u00a0", " "),
        ...style,
      });
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as HTMLElement;
    const name = element.tagName;
    const { formula } = element.dataset;
    if (formula !== undefined) {
      runs.push({ text: "", formula });
      return;
    }
    if (name === "BR") {
      runs.push({ text: "\n", ...style });
      return;
    }
    const { fontWeight, fontStyle, verticalAlign } = element.style;
    const small =
      name === "SUP" || verticalAlign === "super"
        ? "up"
        : name === "SUB" || verticalAlign === "sub"
          ? "down"
          : verticalAlign
            ? undefined
            : style.small;
    const own: TextStyle = {
      bold:
        name === "B" || name === "STRONG"
          ? true
          : fontWeight
            ? fontWeight === "bold" || Number(fontWeight) >= 600
            : Boolean(style.bold),
      italic:
        name === "I" || name === "EM"
          ? true
          : fontStyle
            ? fontStyle === "italic"
            : Boolean(style.italic),
      ...(small ? { small } : {}),
    };
    // Some browsers start a line with an element of its own.
    if ((name === "DIV" || name === "P") && runs.length && !endsLine(runs))
      runs.push({ text: "\n", ...own });
    element.childNodes.forEach((child) => walk(child, own));
  };
  root.childNodes.forEach((child) => walk(child, {}));
  // The last line break only holds the line open.
  const last = runs.at(-1);
  if (last?.text === "\n" && !part) runs.pop();
  return tidyText(runs);
}

const endsLine = (runs: readonly Run[]) => runs.at(-1)?.text.endsWith("\n") ?? false;

/** The text before and after the caret in the field where someone types. */
export function aroundCaret(): { before: Run[]; after: Run[] } | null {
  const selection = window.getSelection();
  const field = selection?.anchorNode?.parentElement?.closest(".sk-figure-field");
  const root = field ?? selection?.anchorNode;
  if (!selection?.rangeCount || !(root instanceof Element)) return null;
  if (!root.matches(".sk-figure-field")) return null;
  return aroundRange(root, selection.getRangeAt(0));
}
/** The text before and after a formula in that field. */
export function aroundFormula(field: Element, formula: Element) {
  const range = document.createRange();
  range.selectNode(formula);
  return aroundRange(field, range, true);
}
function aroundRange(field: Element, range: Range, without = false) {
  const [before, after] = [document.createRange(), document.createRange()];
  before.selectNodeContents(field);
  after.selectNodeContents(field);
  // What is selected stays: a formula comes after it.
  if (without) before.setEnd(range.startContainer, range.startOffset);
  else before.setEnd(range.endContainer, range.endOffset);
  after.setStart(range.endContainer, range.endOffset);
  return {
    before: fromElement(before.cloneContents(), true),
    after: fromElement(after.cloneContents()),
  };
}

/** Without spaces and empty lines at the end, which nobody sees. */
export function trimmed(runs: readonly Run[]): Run[] {
  const kept = runs.map((run) => ({ ...run }));
  while (kept.length) {
    const last = kept.at(-1)!;
    last.text = last.text.trimEnd();
    if (last.text || last.formula) break;
    kept.pop();
  }
  return kept;
}

interface Letter {
  char: string;
  style: TextStyle;
  /** The formula it is a part of, where that shows as its LaTeX. */
  of?: Run;
}

/** Letters as runs again. A formula of which something changed is only letters from now on. */
function joined(letters: readonly Letter[]): Run[] {
  const runs: Run[] = [];
  for (let at = 0; at < letters.length; at++) {
    const { char, style, of } = letters[at]!;
    if (of) {
      const whole = Array.from(textOf([of]));
      const part = letters.slice(at, at + whole.length);
      if (
        part.length === whole.length &&
        part.every((letter, i) => letter.of === of && letter.char === whole[i])
      ) {
        runs.push(of);
        at += whole.length - 1;
        continue;
      }
    }
    runs.push({ text: char, ...style });
  }
  return tidyText(runs);
}

/**
 * Formulas typed as LaTeX between dollar signs. Two prices in a text aren't one: there is no space
 * just inside the signs, and no digit after them.
 */
const TYPED = /(?<![\\$])\$(?![\s$])((?:[^$\\\n]|\\.)+?)(?<!\s)\$(?![\d$])/g;

/** Whether there may be such formulas in a text. */
export const mayHoldTex = (runs: readonly Run[]): boolean =>
  runs.some(({ text }) => text.includes("$"));

/** The text with the formulas typed in it, as far as `may` takes them. */
export function withTypedFormulas(
  runs: readonly Run[],
  may: (tex: string) => boolean,
): Run[] {
  const next: Run[] = [];
  let letters: { char: string; style: TextStyle }[] = [];
  const put = () => {
    const plain = letters.map(({ char }) => char).join("");
    const some = (from: number, to: number) =>
      letters
        .slice(from, to)
        .forEach(({ char, style }) => next.push({ text: char, ...style }));
    let done = 0;
    for (const found of plain.matchAll(TYPED)) {
      const tex = found[1]!;
      if (!may(tex)) continue;
      some(done, found.index);
      next.push({ text: "", formula: tex });
      done = found.index + found[0].length;
    }
    some(done, letters.length);
    letters = [];
  };
  for (const run of runs) {
    if (run.formula) {
      put();
      next.push(run);
    } else {
      // Halves of a sign outside the usual ones stay together: they get the same style.
      const style = styleFields(run);
      letters.push(...run.text.split("").map((char) => ({ char, style })));
    }
  }
  put();
  return tidyHalves(next);
}

/** Joins letters first: half a sign on its own would be left out. */
const tidyHalves = (runs: readonly Run[]): Run[] => {
  const whole: Run[] = [];
  for (const run of runs) {
    const last = whole.at(-1);
    if (last && !last.formula && !run.formula && sameStyle(last, run))
      last.text += run.text;
    else whole.push({ ...run });
  }
  return tidyText(whole);
};

/**
 * Text after a change in a field that shows it on one line without its styles: what was typed looks
 * like the letter before it, and the rest stays as it was.
 */
export function retyped(runs: readonly Run[], typed: string): Run[] {
  const old = runs.flatMap((run) =>
    Array.from(textOf([run]), (char): Letter => ({
      char,
      style: styleFields(run),
      ...(run.formula ? { of: run } : {}),
    })),
  );
  const now = Array.from(typed);
  const same = (was: number, is: number) =>
    (old[was]!.char === "\n" ? " " : old[was]!.char) === now[is];
  const most = Math.min(old.length, now.length);
  let start = 0;
  while (start < most && same(start, start)) start += 1;
  let end = 0;
  while (end < most - start && same(old.length - 1 - end, now.length - 1 - end))
    end += 1;
  const style = (old[start - 1] ?? old[start])?.style ?? {};
  return joined([
    ...old.slice(0, start),
    ...now.slice(start, now.length - end).map((char) => ({ char, style })),
    ...old.slice(old.length - end),
  ]);
}
/** What such a field shows. */
export const onOneLine = (runs: readonly Run[]): string =>
  textOf(runs).replaceAll("\n", " ");
