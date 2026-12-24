import type { FontName, Run } from "./model";
import widths from "./widths.json";

/** The fonts we draw with. `more` and `signs` write what the others can't. */
export type Face = FontName | "more" | "signs";
export type Style = "regular" | "bold" | "italic" | "boldItalic";

/** The names in a picture: a program that has the font uses it, else the next that fits. */
export const FAMILIES: Record<Face, string> = {
  sans: "'DM Sans', Arial, Helvetica, sans-serif",
  serif: "'STIX Two Text', 'Times New Roman', Times, serif",
  mono: "'JetBrains Mono', Menlo, Consolas, monospace",
  more: "Arimo, Arial, Helvetica, sans-serif",
  signs: "'Noto Sans Math', 'Cambria Math', sans-serif",
};

export const styleOf = ({ bold, italic }: Omit<Run, "text">): Style =>
  bold ? (italic ? "boldItalic" : "bold") : italic ? "italic" : "regular";

type Table = Record<string, number[]>;
const tables = widths as Record<Face, Partial<Record<Style, Table>>>;
const read = new Map<Table, Map<number, number>>();

/** How wide a face's characters are, in thousandths of the text's size. */
function widthsOf(face: Face, style: Style): Map<number, number> {
  const table = tables[face][style] ?? tables[face].regular!;
  let map = read.get(table);
  if (!map) {
    map = new Map();
    for (const [first, run] of Object.entries(table))
      run.forEach((width, i) => map!.set(parseInt(first, 16) + i, width));
    read.set(table, map);
  }
  return map;
}

/** Chinese, Japanese, Korean and emoji: as wide as they are high. */
const WIDE =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u;
/** They stand on the letter before them. */
const JOINS = /\p{Mn}|\u200d|\ufe0f/u;

/** The face that writes a character, and how wide it is. A null face is the computer's own font. */
function letter(char: string, font: FontName, style: Style): [Face | null, number] {
  const code = char.codePointAt(0)!;
  for (const face of [font, "more", "signs"] as const) {
    const width = widthsOf(face, style).get(code);
    if (width !== undefined) return [face, JOINS.test(char) ? 0 : width];
  }
  return [null, JOINS.test(char) ? 0 : WIDE.test(char) ? 1000 : 580];
}

/** A piece of a line that one font writes in one style. */
export interface Piece {
  text: string;
  face: Face | null;
  style: Style;
  width: number;
}
export interface Line {
  pieces: Piece[];
  width: number;
}

interface Letter {
  char: string;
  face: Face | null;
  style: Style;
  width: number;
}

/** From one line's middle to the next. */
export const lineHeight = (size: number): number => Math.round(size * 1.42);
/** From the middle of a line down to where its letters stand. */
export const baseline = (size: number): number => size * 0.35;

/** Text as lines at most `most` wide. A word that is wider breaks. */
export function layOut(
  runs: readonly Run[],
  font: FontName,
  size: number,
  most = Infinity,
): Line[] {
  const lines: Line[] = [];
  let line: Letter[] = [];
  // The line started because the last one was full, not because the person pressed Enter.
  let wrapped = false;
  const end = (full: boolean) => {
    // Spaces at the end of a line take no room, so centered text stays centered.
    while (line.length && line.at(-1)!.char === " ") line.pop();
    lines.push(join(line));
    line = [];
    wrapped = full;
  };
  const wide = (letters: Letter[]) =>
    letters.reduce((sum, { width }) => sum + width, 0);
  let word: Letter[] = [];
  const put = () => {
    if (!word.length) return;
    // A thousandth over is rounding, not a word that doesn't fit.
    if (line.length && wide(line) + wide(word) > most + 0.001) end(true);
    for (const one of word) {
      if (line.length && wide(line) + one.width > most + 0.001) end(true);
      line.push(one);
    }
    word = [];
  };
  for (const run of runs) {
    const style = styleOf(run);
    for (const char of run.text) {
      if (char === "\n") {
        put();
        end(false);
        continue;
      }
      const [face, width] = letter(char, font, style);
      const one = { char, face, style, width: (width * size) / 1000 };
      if (char === " ") {
        put();
        // A space at the start of a line that wrapped would push it aside.
        if (line.length || !wrapped) line.push(one);
      } else if (WIDE.test(char)) {
        put();
        word.push(one);
        put();
      } else {
        word.push(one);
        if (/[-–—/]/.test(char)) put();
      }
    }
  }
  put();
  end(false);
  return lines;
}

function join(letters: Letter[]): Line {
  const pieces: Piece[] = [];
  for (const { char, face, style, width } of letters) {
    const last = pieces.at(-1);
    if (last && last.face === face && last.style === style) {
      last.text += char;
      last.width += width;
    } else pieces.push({ text: char, face, style, width });
  }
  return { pieces, width: pieces.reduce((sum, { width }) => sum + width, 0) };
}

/** How large text is once it is laid out. */
export const sizeOf = (lines: readonly Line[], size: number) => ({
  width: Math.max(0, ...lines.map(({ width }) => width)),
  height: lines.length * lineHeight(size),
});
