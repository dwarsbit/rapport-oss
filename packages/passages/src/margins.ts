import { PAGE_ENDS } from "./works-data.js";
import {
  readPassage,
  roman,
  schemeOf,
  type Point,
  type SchemeId,
  type WorkHint,
} from "./schemes.js";

/**
 * Finding a work's numbers on the pages of an edition: beside the text, or in brackets in
 * it. Every string that may be a number is a candidate; the numbers are the longest run of
 * candidates that goes up as the work does. A lone `b` counts because it follows `514a`,
 * and a page number of the edition itself drops out because it doesn't fit the run.
 */

/** A piece of a page's text, in points from the page's top left; `y` is its baseline. */
export interface TextPiece {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageText {
  page: number;
  width: number;
  height: number;
  pieces: TextPiece[];
}

/**
 * Where something is in a file: its page (or chapter), and how far down it, from 0 to 1. On
 * a page with two columns, or a scan of two pages at once, the second column goes from 1 to 2.
 */
export interface Place {
  page: number;
  at: number;
}

/** Where a number stands on its page, for marking it: shares of the page's width and height. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A string that may be a number. */
export interface Candidate extends Place {
  text: string;
  /** In brackets in the text, not beside it. */
  inline?: boolean;
  /** A bit of ink as wide as one letter: it can be the next one, whatever it was read as. */
  letter?: boolean;
  /** On a page, not in running text. */
  box?: Box;
}

/** A number someone checked or filled in: it always counts. */
export interface Anchor extends Place {
  text: string;
}

/** A number found on a page. */
export interface Mark extends Place {
  /** The whole number: `514b`, where the page says `b`. */
  text: string;
  point: Point;
  /** What the page says there, as it was read. */
  read: string;
  inline: boolean;
  box?: Box;
}

export interface ReadOptions extends WorkHint {
  /** Where the work starts and ends: numbers outside it don't count. */
  range?: { from: Point; to: Point } | null;
  anchors?: Anchor[];
  /**
   * Whether the text was recognized from a scan: numbers read a little wrong count, and a
   * page's letters only when all of them were found.
   */
  scan?: boolean;
}

/** The schemes whose numbers editions print beside the text. */
export type PrintedScheme = "stephanus" | "bekker" | "akademie" | "ab" | "at";
export const isPrinted = (id: SchemeId): id is PrintedScheme => schemeOf(id).printed;

// The text beside the column, and in brackets in it.

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1];

interface Run {
  pieces: TextPiece[];
  x: number;
  right: number;
  y: number;
  height: number;
}

/** What a bracket has to hold to be a number: `[514a]`, `[4:421]`, `[A51/B75]`. */
const BRACKETED =
  /[[⟦]\s*((?:\d{1,4}\s?[a-f]?\d{0,2})|(?:[a-f])|(?:(?:AA|Ak\.?|AT)?\s?(?:\d{1,2}|[IVX]{1,5})\s?[:.,\s]\s?\d{1,3})|(?:[AB]\s?(?:\d{1,3}|[ivxl]+)(?:\s?[/|,=]\s?[AB]\s?(?:\d{1,3}|[ivxl]+))?))\s*[\]⟧]/gi;

const bracketed = (text: string) =>
  [...text.matchAll(BRACKETED)].map((m) => ({ text: m[1], at: m.index }));

/** The candidates in running text, such as a chapter: places are shares of its length. */
export function candidatesIn(text: string, page: number): Candidate[] {
  return bracketed(text).map((m) => ({
    page,
    at: m.at / Math.max(1, text.length),
    text: m.text,
    inline: true,
  }));
}

/** The lines of a page, cut where a gap is wider than a space. */
function runsOf(pieces: TextPiece[]): Run[] {
  const runs: Run[] = [];
  for (const piece of [...pieces].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const right = piece.x + piece.width;
    const room = piece.height * 1.1;
    const run = runs.findLast(
      (r) =>
        Math.abs(r.y - piece.y) < Math.max(3.2, piece.height * 0.45) &&
        ((piece.x - r.right < room && piece.x >= r.x) ||
          (r.x - right < room && r.x >= piece.x)),
    );
    if (run) {
      run.pieces.push(piece);
      run.x = Math.min(run.x, piece.x);
      run.right = Math.max(run.right, right);
      if (piece.width > 40) run.y = piece.y;
    } else
      runs.push({
        pieces: [piece],
        x: piece.x,
        right,
        y: piece.y,
        height: piece.height,
      });
  }
  return runs;
}

/** The columns of text on a page: one, or two next to each other. */
function columnsOf(runs: Run[], width: number): Run[][] {
  const wide = runs.filter((r) => r.right - r.x > width * 0.42);
  const half = runs.filter((r) => r.right - r.x > width * 0.22);
  const left = half.filter((r) => r.right < width * 0.54);
  const right = half.filter((r) => r.x > width * 0.46);
  if (left.length >= 5 && right.length >= 5 && wide.length < left.length / 2)
    return [left, right];
  return wide.length ? [wide] : [];
}

/** The middle of the page between two columns, in points from the left; null with one. */
export function gutterOf(page: PageText): number | null {
  const columns = columnsOf(
    runsOf(page.pieces.filter((p) => p.text.trim())),
    page.width,
  );
  return columns.length === 2
    ? (middle(columns[0].map((r) => r.right)) + middle(columns[1].map((r) => r.x))) / 2
    : null;
}

const boxOf = (
  page: PageText,
  left: number,
  right: number,
  baseline: number,
  height: number,
): Box => ({
  left: left / page.width,
  top: (baseline - height) / page.height,
  width: (right - left) / page.width,
  height: (height * 1.2) / page.height,
});

/** The strings of a page that may be numbers, in reading order. */
export function candidatesOn(page: PageText): Candidate[] {
  const pieces = page.pieces.filter((p) => p.text.trim());
  const runs = runsOf(pieces);
  const columns = columnsOf(runs, page.width);
  const gutter =
    columns.length === 2
      ? (middle(columns[0].map((r) => r.right)) + middle(columns[1].map((r) => r.x))) /
        2
      : Infinity;
  const found: Array<Candidate & { x: number }> = [];
  columns.forEach((lines, column) => {
    const own = (x: number) => (column === 0 ? x < gutter : x >= gutter);
    const top = Math.min(...lines.map((r) => r.y));
    const bottom = Math.max(...lines.map((r) => r.y));
    const line = middle(lines.map((r) => r.height)) * 1.25;
    const at = (y: number) => column + Math.min(Math.max(y / page.height, 0), 0.9999);
    // Beside the column, whatever the gap: joined by line and side.
    const beside: Array<{
      right: boolean;
      y: number;
      height: number;
      pieces: TextPiece[];
    }> = [];
    const taken = new Set<TextPiece>();
    for (const piece of pieces) {
      if (!own(piece.x + piece.width / 2)) continue;
      if (piece.y < top - line * 1.9 || piece.y > bottom + line * 1.5) continue;
      // The column's edges here: a scan is seldom straight.
      const near = [...lines]
        .sort((a, b) => Math.abs(a.y - piece.y) - Math.abs(b.y - piece.y))
        .slice(0, 5);
      const isLeft = piece.x + piece.width < middle(near.map((r) => r.x)) - 1.5;
      const isRight = piece.x > middle(near.map((r) => r.right)) + 1.5;
      if (!isLeft && !isRight) continue;
      taken.add(piece);
      const same = beside.find(
        (b) => b.right === isRight && Math.abs(b.y - piece.y) < piece.height * 0.6,
      );
      if (!same)
        beside.push({
          right: isRight,
          y: piece.y,
          height: piece.height,
          pieces: [piece],
        });
      else {
        same.pieces.push(piece);
        if (piece.height > same.height) {
          same.y = piece.y;
          same.height = piece.height;
        }
      }
    }
    for (const { y, pieces } of beside) {
      pieces.sort((a, b) => a.x - b.x);
      const last = pieces[pieces.length - 1];
      found.push({
        page: page.page,
        at: at(y),
        x: pieces[0].x,
        text: pieces.map((p) => p.text.trim()).join(""),
        box: boxOf(page, pieces[0].x, last.x + last.width, y, last.height),
      });
    }
    for (const run of runs) {
      if (!own((run.x + run.right) / 2)) continue;
      const text = run.pieces
        .filter((p) => !taken.has(p))
        .sort((a, b) => a.x - b.x)
        .map((p) => p.text.trim())
        .join(" ");
      for (const m of bracketed(text))
        found.push({
          page: page.page,
          at: at(run.y),
          x: run.x + ((run.right - run.x) * m.at) / text.length,
          text: m.text,
          inline: true,
          box: boxOf(page, run.x, run.right, run.y, run.height),
        });
    }
  });
  const same = 3 / page.height;
  return found
    .sort((a, b) => (Math.abs(a.at - b.at) < same ? a.x - b.x : a.at - b.at))
    .map(({ x: _x, ...candidate }) => candidate);
}

// Candidates to numbers. In each scheme a number has an order: where it is in the count.

/** What a string can be: a whole number, or what comes next after another. */
interface Reading {
  order?: number;
  next?: (before: number) => number;
  /** Read with a doubt, which counts for less than a sure one. */
  weak?: boolean;
  /** Not read at all: only taken where the run asks for it. */
  guess?: boolean;
}

/** A scheme as printed on a page. */
interface Printed {
  read(text: string, scan: boolean): Reading[];
  /** How far numbers are apart as a rule, in the scheme's order. */
  step: number;
  order(point: Point): number;
  text(order: number): string;
}

const LETTERS = "abcdef";

/** The sections pages of Plato end on, when that isn't e: 515a comes right after 514c. */
const ENDS = new Set(PAGE_ENDS.split(" "));
const endsPage = (order: number, letters: number) =>
  order % 6 === letters - 1 ||
  (letters === 5 && ENDS.has(`${Math.floor(order / 6)}${LETTERS[order % 6]}`));

/** The first number after `before` that is `at` in a count that starts again every `every`. */
const nextIn = (before: number, at: number, every: number) =>
  before + 1 + ((((at - (before + 1)) % every) + every) % every);

/** Digits as a scan's reader mistakes them. */
const digits = (text: string) =>
  Number(
    text
      .replace(/[oO]/g, "0")
      .replace(/[lI|]/g, "1")
      .replace(/S/g, "5")
      .replace(/G/g, "6"),
  );

const strip = (text: string) => text.replace(/[[\]().,|*'"’”·•]/g, "").trim();

const stephanus: Printed = {
  step: 1,
  order: ({ at }) => at[0] * 6 + (at[1] ?? 1) - 1,
  text: (order) => `${Math.floor(order / 6)}${LETTERS[order % 6]}`,
  read(raw, scan) {
    const text = strip(raw).replace(/\s/g, "");
    const whole = (
      scan ? /^([\doOlIS]{1,4})([a-f])$/i : /^(?:St\.?)?(\d{1,4})([a-f])$/i
    ).exec(text);
    if (whole && /\d/.test(whole[1]))
      return [
        { order: digits(whole[1]) * 6 + LETTERS.indexOf(whole[2].toLowerCase()) },
      ];
    // A page number alone stands where the page starts.
    if (/^\d{1,4}$/.test(text))
      return [
        { order: Number(text) * 6, weak: true },
        ...(scan && text.length === 4
          ? [{ order: Number(text.slice(0, 3)) * 6, weak: true }]
          : []),
      ];
    const next = (letter: number, weak = false) => ({
      next: (before: number) => nextIn(before, letter, 6),
      weak,
    });
    if (/^[a-f]$/i.test(text)) return [next(LETTERS.indexOf(text.toLowerCase()))];
    if (!scan) return [];
    if (/^(?:b[eb]|e[be])$/i.test(text)) return [next(1), next(4)];
    if (/^[©¢€]$/.test(text)) return [next(2)];
    return [];
  },
};

const bekker: Printed = {
  step: 20,
  order: ({ at }) => (at[0] * 2 + at[1] - 1) * 60 + (at[2] ?? 1),
  text(order) {
    const column = Math.floor(order / 60);
    return `${column >> 1}${LETTERS[column % 2]}${order % 60}`;
  },
  read(raw, scan) {
    const text = strip(raw);
    const whole = /^(\d{1,4})\s*([ab])\s*(\d{0,2})$/i.exec(text);
    if (whole)
      return [
        {
          order:
            (Number(whole[1]) * 2 + LETTERS.indexOf(whole[2].toLowerCase())) * 60 +
            Number(whole[3] || 1),
        },
      ];
    const lost = scan ? /^(\d{3,4})[^\dab]?(\d{1,2})$/.exec(text) : null;
    if (lost && (Number(lost[2]) === 1 || Number(lost[2]) % 5 === 0))
      return [0, 1].map((column) => ({
        order: (Number(lost[1]) * 2 + column) * 60 + Number(lost[2]),
        weak: true,
      }));
    const line = /^\d{1,2}$/.test(text) ? Number(text) : 0;
    return line > 0 && line < 60 && line % 5 === 0
      ? // Only down its own column: where the next one starts was printed too, and missed.
        [
          {
            next: (before) => (line > before % 60 ? before - (before % 60) + line : -1),
          },
        ]
      : [];
  },
};

/** Pages of one volume of a collected edition: `4:421`, `421`, `AT VII 25`. */
const pages = (volume: string, name: (page: number) => string): Printed => ({
  step: 1,
  order: ({ at }) => at[0],
  text: name,
  read(raw) {
    const text = raw
      .replace(/[[\]()|]/g, "")
      .replace(/^(?:AA|Ak\.?|AT)\s*/i, "")
      .trim();
    const both = /^(\d{1,2}|[ivx]+[ab]?)\s*[:;.,\s]\s*(\d{1,3})$/i.exec(text);
    if (both) {
      const v = /^\d+$/.test(both[1])
        ? Number(both[1])
        : roman(both[1].replace(/[ab]$/i, ""));
      const own = /^\d+$/.test(volume) ? Number(volume) : roman(volume);
      return v === own ? [{ order: Number(both[2]) }] : [];
    }
    return /^\d{1,3}$/.test(text) ? [{ order: Number(text), weak: true }] : [];
  },
});

/** The pages of one of the two editions of Kant's first Critique; the preface has Roman ones. */
const PREFACE = -1000;
const edition = (letter: "A" | "B"): Printed => ({
  step: 1,
  order: ({ at }) => (at[0] === 0 ? PREFACE + at[1] : at[1]),
  text: (order) => letter + (order < 0 ? toRoman(order - PREFACE) : String(order)),
  read(raw, scan) {
    const text = scan
      ? raw
          .replace(/(?<=[AB\d]\s?)[lI|](?![a-z])/g, "1")
          .replace(/(?<=[AB\d]\s?)G/g, "6")
          .replace(/(?<=[AB\d]\s?)S/g, "5")
          .replace(/(?<=[AB\d]\s?)[oO]/g, "0")
      : raw;
    const mark = scan ? (letter === "A" ? "[aA]?[A4]" : "[B8]") : letter;
    const page = new RegExp(`(?:^|[^A-Za-z])${mark}\\s*(\\d{1,3})(?!\\d)`).exec(text);
    if (page) return [{ order: Number(page[1]) }];
    const preface = new RegExp(`(?:^|[^A-Za-z])${letter}\\s*([ivxl]+)(?![a-z])`).exec(
      text,
    );
    const n = preface && roman(preface[1]);
    return n ? [{ order: PREFACE + n }] : [];
  },
});

function toRoman(n: number): string {
  let out = "";
  for (const [mark, value] of [
    ["l", 50],
    ["xl", 40],
    ["x", 10],
    ["ix", 9],
    ["v", 5],
    ["iv", 4],
    ["i", 1],
  ] as const)
    for (; n >= value; n -= value) out += mark;
  return out;
}

/** A scheme's counts on a page, each with the group its points are in. */
function countsOf(
  id: PrintedScheme,
  volume: string | undefined,
): Array<{ group: string; printed: Printed }> {
  if (id === "stephanus") return [{ group: "", printed: stephanus }];
  if (id === "bekker") return [{ group: "", printed: bekker }];
  if (id === "ab")
    return (["A", "B"] as const).map((letter) => ({
      group: letter,
      printed: edition(letter),
    }));
  if (!volume) return [];
  const point = (page: number) => readPassage(id, String(page), { volume });
  const group = point(1)?.spans[0].from.group;
  return group === undefined
    ? []
    : [
        {
          group,
          printed: pages(volume, (page) => point(page)?.text ?? String(page)),
        },
      ];
}

/** The volume most candidates name, for a work that isn't known: `4` in `4:421`. */
function volumeIn(id: PrintedScheme, candidates: Candidate[]): string | undefined {
  if (id !== "akademie" && id !== "at") return undefined;
  const count = new Map<string, number>();
  for (const { text } of candidates) {
    const group = readPassage(id, strip(text))?.spans[0].from.group;
    if (group) count.set(group, (count.get(group) ?? 0) + 1);
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 3 ? best[0] : undefined;
}

const before = (a: Place, b: Place) => a.page - b.page || a.at - b.at;
/** Two places on one line of a page. */
const SAME_LINE = 0.008;
const sameLine = (a: Place, b: Place) =>
  a.page === b.page && Math.abs(a.at - b.at) < SAME_LINE;

/** The longest run of candidates that go up, each step no bigger than it has to be. */
function follow(
  candidates: Array<Candidate & { fixed?: number }>,
  printed: Printed,
  low: number,
  high: number,
  scan: boolean,
  /** The orders a work has no numbers for, as `f` in Plato. */
  skipped: (order: number) => boolean,
): Array<{ order: number; candidate: Candidate }> {
  interface State {
    index: number;
    order: number;
    score: number;
    from: State | null;
  }
  /** How many candidates back a number can follow on. */
  const WINDOW = 72;
  const states: State[] = [];
  candidates.forEach((candidate, index) => {
    const readings: Reading[] =
      candidate.fixed !== undefined
        ? [{ order: candidate.fixed }]
        : printed.read(candidate.text, scan);
    if (candidate.letter && printed === stephanus)
      readings.push({ next: (o) => (skipped(o + 1) ? o + 2 : o + 1), guess: true });
    for (const reading of readings) {
      const best = new Map<number, State>();
      const put = (order: number, score: number, from: State | null) => {
        if (order < low || order > high || skipped(order)) return;
        const had = best.get(order);
        if (!had || had.score < score) best.set(order, { index, order, score, from });
      };
      const worth =
        candidate.fixed !== undefined
          ? 12
          : reading.guess
            ? 0.35
            : reading.weak
              ? 0.8
              : 1;
      if (reading.order !== undefined)
        put(reading.order, reading.weak ? 0.3 : worth, null);
      for (let k = states.length - 1; k >= Math.max(0, states.length - WINDOW); k--) {
        const last = states[k];
        const at = candidates[last.index];
        if (last.index === index) continue;
        // One number a line: what stands at both sides is the same one twice.
        if (printed === stephanus && !candidate.inline && sameLine(at, candidate))
          continue;
        const order = reading.order ?? reading.next!(last.order);
        if (order <= last.order) continue;
        const jump = (order - last.order) / printed.step;
        put(
          order,
          last.score + worth - Math.min(2.5, Math.max(0, jump - 1) * 0.12),
          last,
        );
      }
      states.push(...[...best.values()].sort((a, b) => b.score - a.score).slice(0, 4));
    }
  });
  let end = states.reduce<State | null>(
    (best, state) => (!best || state.score > best.score ? state : best),
    null,
  );
  const run: Array<{ order: number; candidate: Candidate }> = [];
  for (; end; end = end.from)
    run.unshift({ order: end.order, candidate: candidates[end.index] });
  return run;
}

/** Whether a work's pages have a section `f`, as Plutarch's do and Plato's don't. */
function hasF(candidates: Candidate[]): boolean {
  const count = (letter: string) =>
    candidates.filter((c) => new RegExp(`^\\d{0,4}${letter}$`, "i").test(strip(c.text)))
      .length;
  return count("f") * 2 > count("e") && count("f") > 1;
}

/** Fewer numbers than this are a coincidence, not a numbering. */
const ENOUGH = 3;

/** The work's numbers among a file's candidates, in the order of the file. */
export function readMarks(
  candidates: Candidate[],
  id: PrintedScheme,
  options: ReadOptions = {},
): Mark[] {
  const anchors = options.anchors ?? [];
  const volume = options.volume ?? volumeIn(id, candidates);
  const scan = Boolean(options.scan);
  const sorted = [...candidates].sort(before);
  const marks: Mark[] = [];
  for (const { group, printed } of countsOf(id, volume)) {
    const fixed = anchors.flatMap((anchor) =>
      (readPassage(id, anchor.text, { volume })?.spans ?? [])
        .filter((span) => span.from.group === group)
        .map((span) => {
          const there = sorted.find((c) => !c.inline && sameLine(anchor, c));
          return {
            page: anchor.page,
            at: anchor.at,
            text: there?.text ?? anchor.text,
            ...(there?.box ? { box: there.box } : {}),
            fixed: printed.order(span.from),
          };
        }),
    );
    const all = [
      ...sorted.filter((c) => c.inline || !fixed.some((f) => sameLine(f, c))),
      ...fixed,
    ].sort(before);
    const inGroup = (point?: Point) => point && point.group === group;
    const range = options.range;
    const low = inGroup(range?.from) ? printed.order(range!.from) : -Infinity;
    const high = inGroup(range?.to) ? printed.order(range!.to) : Infinity;
    const five = printed === stephanus && !hasF(sorted);
    const skipped = (order: number) => five && order % 6 === 5;
    let run = follow(all, printed, low, high, scan, skipped);
    if (scan && printed === stephanus) run = wholePages(run, five ? 5 : 6, fixed);
    if (run.length < ENOUGH && !fixed.length) continue;
    for (const { order, candidate } of run) {
      const text = printed.text(order);
      const point = readPassage(id, text, { volume })?.spans[0].from;
      if (point)
        marks.push({
          page: candidate.page,
          at: candidate.at,
          text,
          point,
          read: candidate.text,
          inline: Boolean(candidate.inline),
          ...(candidate.box ? { box: candidate.box } : {}),
        });
    }
  }
  return marks.sort(before);
}

/**
 * Of a scan, the letters of the pages where all of them were found: with one missing, the
 * others may each be the next one, so only the page counts.
 */
function wholePages(
  run: Array<{ order: number; candidate: Candidate }>,
  letters: number,
  fixed: Array<{ fixed: number }>,
) {
  const pageOf = (order: number) => Math.floor(order / 6);
  const found = new Map<number, number[]>();
  for (const { order } of run)
    found.set(pageOf(order), [...(found.get(pageOf(order)) ?? []), order]);
  const whole = (page: number) => {
    const orders = found.get(page) ?? [];
    const last = orders[orders.length - 1];
    return orders.length === (last % 6) + 1 && endsPage(last, letters);
  };
  const kept = new Set(fixed.map((f) => f.fixed));
  return run.filter(
    ({ order, candidate }, i) =>
      whole(pageOf(order)) ||
      kept.has(order) ||
      // The page itself: read as a number, or where the letters start again.
      (order % 6 === 0 && (/\d/.test(candidate.text) || i === 0)),
  );
}

// From places to numbers, and back.

const orderOf = (id: PrintedScheme, point: Point): number =>
  id === "stephanus"
    ? stephanus.order(point)
    : id === "bekker"
      ? bekker.order(point)
      : id === "ab" && point.at[0] === 0
        ? PREFACE + point.at[1]
        : point.at[point.at.length - 1];

const lettersIn = (marks: Mark[]) =>
  marks.some((m) => m.point.at[1] === 6 && m.point.group === "") ? 6 : 5;

/** The order right after a mark's, when nothing is missing between them. */
function follows(id: PrintedScheme, mark: Mark, next: Mark, letters: number): boolean {
  const a = orderOf(id, mark.point);
  const b = orderOf(id, next.point);
  if (id === "stephanus")
    return b === a + 1 || (b === (Math.floor(a / 6) + 1) * 6 && endsPage(a, letters));
  if (id === "bekker") {
    if (Math.floor(a / 60) === Math.floor(b / 60)) return b - a <= 5;
    return Math.floor(b / 60) === Math.floor(a / 60) + 1 && b % 60 === 1 && a % 60 > 20;
  }
  return b === a + 1;
}

const lastBy = (marks: Mark[], place: Place) =>
  marks.findLastIndex(
    (m) =>
      m.page < place.page ||
      (m.page === place.page && m.at <= place.at + SAME_LINE * (m.inline ? 0 : 0.5)),
  );

/**
 * The passage between two places of a file, as it is cited: `514a`, `518c–d`, `A51/B75`.
 * Where a number is missing it says no more than is sure: `531`, without a letter. Null
 * when the numbers don't say, as in a preface.
 */
export function passageAt(
  marks: Mark[],
  id: PrintedScheme,
  from: Place,
  to: Place,
): string | null {
  const parts: Array<[string, string]> = [];
  for (const group of new Set(marks.map((m) => m.point.group))) {
    const own = marks.filter((m) => m.point.group === group);
    const part = span(own, id, from, to);
    if (part) parts.push(part);
  }
  if (!parts.length) return null;
  parts.sort();
  const starts = parts.map(([start]) => start).join("/");
  const ends = parts.map(([, end]) => end).join("/");
  const text = starts === ends ? starts : `${starts}–${ends}`;
  const volume =
    id === "akademie" || id === "at"
      ? marks[0].point.group.replace(/^AT /, "")
      : undefined;
  return readPassage(id, text, { volume })?.text ?? null;
}

function span(
  marks: Mark[],
  id: PrintedScheme,
  from: Place,
  to: Place,
): [string, string] | null {
  const letters = lettersIn(marks);
  const first = lastBy(marks, from);
  const last = Math.max(first, lastBy(marks, to));
  if (first < 0) return null;
  const start = marks[first];
  const end = marks[last];
  const next: Mark | undefined = marks[last + 1];
  // Past the last number, only what is close to it is still the work.
  if (!next && to.page > end.page + 1) return null;
  const sure = (i: number) =>
    !marks[i + 1] || follows(id, marks[i], marks[i + 1], letters);
  const all = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  if (id === "bekker") {
    if (all.every(sure))
      return next && !(first === last && to.page === end.page && to.at === end.at)
        ? [start.text, next.text]
        : [start.text, end.text];
    // A column starts at line 1: what comes before that is in the one before it.
    const column = (m: Mark) => m.text.replace(/\d+$/, "");
    const until = Math.floor((next ? orderOf(id, next.point) - 2 : Infinity) / 60);
    const own = Math.floor(orderOf(id, end.point) / 60);
    return until <= own ? [column(start), column(end)] : null;
  }
  if (sure(first) && sure(last)) return [start.text, end.text];
  const reach = next && !sure(last) ? orderOf(id, next.point) - 1 : null;
  if (id === "stephanus") {
    const page = (m: Mark) => String(m.point.at[0]);
    const endPage = reach === null ? end.point.at[0] : Math.floor(reach / 6);
    return endPage <= end.point.at[0] ? [page(start), page(end)] : null;
  }
  return reach === null || reach === orderOf(id, end.point)
    ? [start.text, end.text]
    : null;
}

/** Where a passage starts, for going to it: its own number, or the last one before it. */
export function placeOf(
  marks: Mark[],
  id: PrintedScheme,
  text: string,
  hint: WorkHint = {},
): Mark | null {
  const volume = hint.volume ?? marks[0]?.point.group;
  const passage = readPassage(id, text, volume ? { volume } : {});
  for (const { from } of passage?.spans ?? []) {
    const own = marks.filter((m) => m.point.group === from.group);
    if (!own.length) continue;
    const order = orderOf(id, from);
    const at = own.findLastIndex((m) => orderOf(id, m.point) <= order);
    if (at < 0) continue;
    const last = own[own.length - 1];
    // A number far past the last one isn't in this file.
    if (
      own[at] === last &&
      order > orderOf(id, last.point) + (id === "bekker" ? 60 : 6)
    )
      continue;
    return own[at];
  }
  return null;
}

/** Numbers that should be between two others and aren't. */
export interface Gap {
  after: Mark;
  before: Mark;
  /** The first number missing. */
  text: string;
  /** How many are missing. */
  count: number;
  /** Something beside the text there that Binder couldn't read. */
  candidate: Candidate | null;
}

export function gapsIn(
  marks: Mark[],
  id: PrintedScheme,
  candidates: Candidate[] = [],
): Gap[] {
  const gaps: Gap[] = [];
  const letters = lettersIn(marks);
  for (const group of new Set(marks.map((m) => m.point.group))) {
    const own = marks.filter((m) => m.point.group === group);
    own.slice(0, -1).forEach((mark, i) => {
      const next = own[i + 1];
      if (follows(id, mark, next, letters)) return;
      const a = orderOf(id, mark.point);
      const b = orderOf(id, next.point);
      if (a < 0 && b >= 0) return;
      let text: string;
      let count: number;
      if (id === "stephanus") {
        const first = endsPage(a, letters) ? (Math.floor(a / 6) + 1) * 6 : a + 1;
        text = stephanus.text(first);
        count = 0;
        for (let order = first; order < b; order++) {
          count++;
          if (endsPage(order, letters)) order = (Math.floor(order / 6) + 1) * 6 - 1;
        }
      } else if (id === "bekker") {
        // Only whole columns: how often an edition prints the lines differs.
        const columns = Math.floor(b / 60) - Math.floor(a / 60) - 1;
        if (columns < 1) return;
        text = bekker.text((Math.floor(a / 60) + 1) * 60 + 1);
        count = columns;
      } else {
        const count1 = b - a - 1;
        text =
          readPassage(id, mark.text.replace(/\d+$/, String(a + 1)), {})?.text ?? "";
        count = count1;
      }
      const between = candidates.filter(
        (c) =>
          !c.inline &&
          before(c, mark) > 0 &&
          before(c, next) < 0 &&
          !sameLine(c, mark) &&
          !sameLine(c, next) &&
          c.text.length <= 8,
      );
      gaps.push({
        after: mark,
        before: next,
        text,
        count,
        candidate: between.length === count ? between[0] : null,
      });
    });
  }
  return gaps.sort((a, b) => before(a.after, b.after));
}

/**
 * Two numbers to check against the page, far apart: one near the start of the work and one
 * near its end, whole ones where the page prints them so.
 */
export function toCheck(marks: Mark[]): Mark[] {
  if (marks.length < 2) return marks;
  const near = (share: number) => {
    const at = Math.round((marks.length - 1) * share);
    const around = [0, 1, -1, 2, -2, 3, -3, 4, -4]
      .map((d) => marks[at + d])
      .filter(Boolean);
    return around.find((m) => /\d/.test(m.read)) ?? marks[at];
  };
  const first = near(0.25);
  // The second is where the count has gone on longest: a mistake on the way shows there.
  const last = marks[Math.max(marks.length - 1 - Math.round(marks.length * 0.05), 1)];
  return first === last ? [marks[0], last] : [first, last];
}

/** A number as an item keeps it: `514a @ 223:0.12`. */
export const writeAnchor = ({ text, page, at }: Anchor) =>
  `${text} @ ${page}:${Number(at.toFixed(4))}`;

export function readAnchor(value: string): Anchor | null {
  const m = /^(.+?)\s*@\s*(\d{1,6}):([01](?:\.\d+)?)$/.exec(value.trim());
  return m ? { text: m[1], page: Number(m[2]), at: Number(m[3]) } : null;
}
