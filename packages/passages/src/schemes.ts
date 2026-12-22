/**
 * The numbers scholars cite a work by, whatever the edition: Stephanus
 * pages for Plato, Bekker's for Aristotle, act, scene and line for a
 * play. Each scheme here reads a passage as people write it, says what
 * comes before what, and writes it one way: `514a`, `1103a14–18`,
 * `A51/B75`.
 */
export type SchemeId =
  | "stephanus"
  | "bekker"
  | "akademie"
  | "ab"
  | "at"
  | "dk"
  | "section"
  | "decimal"
  | "book"
  | "summa"
  | "act"
  | "verse";

/** What a scheme needs to know of the work, for numbers written short. */
export interface WorkHint {
  /** The volume the work is in, in the Akademie edition or Adam and Tannery's: `4`, `VII`. */
  volume?: string;
}

/** One place in a work: its numbers, from large to small. */
export interface Point {
  /**
   * What the numbers count in, when that is more than one thing: `A` or `B` for Kant's two
   * editions, a book of the Bible, a volume. Points in different groups don't compare.
   */
  group: string;
  at: number[];
}

export interface Span {
  from: Point;
  to: Point;
}

export interface Passage {
  /** The passage as every app writes it. */
  text: string;
  /** The places it covers: more than one for a list, or for both of Kant's editions. */
  spans: Span[];
}

/** One place, read: its text and where it is (in both of Kant's editions, two places). */
interface Read {
  text: string;
  points: Point[];
}

export interface Scheme {
  id: SchemeId;
  /** A passage in it, to show what it looks like. */
  example: string;
  /** Whether editions print the numbers in the margin or in brackets, where Binder reads them. */
  printed: boolean;
  one(text: string, hint: WorkHint): Read | null;
  /** What follows a dash, made whole from what comes before it: `b` after `518a` is `518b`. */
  rest(before: string, after: string): string[];
  /** What follows a dash as it is written: only what differs. */
  short(before: string, after: string): string;
}

const LETTERS = "abcdef";
const ROMAN: Record<string, number> = {
  i: 1,
  v: 5,
  x: 10,
  l: 50,
  c: 100,
  d: 500,
  m: 1000,
};

/** A Roman numeral's number; null when it isn't one. */
export function roman(text: string): number | null {
  const s = text.toLowerCase();
  if (!/^m*(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/.test(s) || !s)
    return null;
  let sum = 0;
  for (let i = 0; i < s.length; i++) {
    const n = ROMAN[s[i]];
    sum += n < (ROMAN[s[i + 1]] ?? 0) ? -n : n;
  }
  return sum;
}

const number = (text: string): number | null =>
  /^\d+$/.test(text) ? Number(text) : roman(text);

const point = (at: number[], group = ""): Point => ({ group, at });
const read = (text: string, ...points: Point[]): Read => ({ text, points });

/** `after` written short: from the last number that differs, where both are cut by `cut`. */
const lastPart =
  (cut: RegExp) =>
  (before: string, after: string): string => {
    const at = (text: string) => {
      const found = [...text.matchAll(cut)].pop();
      return found ? found.index + found[0].length : 0;
    };
    const a = at(before);
    const b = at(after);
    return a === b && before.slice(0, a) === after.slice(0, b) ? after.slice(b) : after;
  };

/** What follows a dash with the start of what comes before it, for numbers cut by `cut`. */
const withStart =
  (cut: RegExp) =>
  (before: string, after: string): string[] => {
    const ends = [...before.matchAll(cut)].map((m) => m.index + m[0].length).reverse();
    return [...ends.map((end) => before.slice(0, end) + after), after];
  };

/** Numbers with dots between them, `2.37.1` or `II.37.1`: from `min` to `max` of them. */
function dotted(text: string, min: number, max: number): Read | null {
  const parts = text.split(/\s*[.,:]\s*/);
  if (parts.length < min || parts.length > max) return null;
  const at = parts.map(number);
  return at.every((n): n is number => n !== null)
    ? read(at.join("."), point(at))
    : null;
}

const SCHEME_LIST: Scheme[] = [
  {
    id: "stephanus",
    example: "514a",
    printed: true,
    one(text) {
      const m = /^(\d{1,4})\s?([a-f])?(\d{1,2})?$/i.exec(text);
      if (!m || (m[3] && !m[2])) return null;
      const letter = m[2]?.toLowerCase() ?? "";
      return read(
        m[1] + letter + (m[3] ?? ""),
        point([
          Number(m[1]),
          ...(letter ? [LETTERS.indexOf(letter) + 1] : []),
          ...(m[3] ? [Number(m[3])] : []),
        ]),
      );
    },
    rest(before, after) {
      const m = /^(\d+)([a-f])?/.exec(before);
      if (!m) return [after];
      return /^[a-f]/i.test(after)
        ? [m[1] + after]
        : [
            ...(m[2] && /\d$/.test(before) && before !== m[1] ? [m[0] + after] : []),
            after,
          ];
    },
    short(before, after) {
      const a = /^(\d+)([a-f]?)(\d*)$/.exec(before);
      const b = /^(\d+)([a-f]?)(\d*)$/.exec(after);
      if (!a || !b || a[1] !== b[1] || !b[2]) return after;
      return a[2] === b[2] && b[3] ? b[3] : b[2] + b[3];
    },
  },
  {
    id: "bekker",
    example: "1094a1",
    printed: true,
    one(text) {
      const m = /^(\d{1,4})\s?([ab])\s?(\d{1,2})?$/i.exec(text);
      if (!m) return null;
      const letter = m[2].toLowerCase();
      return read(
        m[1] + letter + (m[3] ?? ""),
        point([
          Number(m[1]),
          LETTERS.indexOf(letter) + 1,
          ...(m[3] ? [Number(m[3])] : []),
        ]),
      );
    },
    rest(before, after) {
      const m = /^(\d+)([ab])(\d*)$/.exec(before);
      if (!m) return [after];
      if (/^[ab]/i.test(after)) return [m[1] + after];
      return [...(m[3] ? [m[1] + m[2] + after] : []), after];
    },
    short(before, after) {
      const a = /^(\d+)([ab])(\d*)$/.exec(before);
      const b = /^(\d+)([ab])(\d*)$/.exec(after);
      if (!a || !b || a[1] !== b[1]) return after;
      return a[2] === b[2] && b[3] ? b[3] : b[2] + b[3];
    },
  },
  {
    id: "akademie",
    example: "4:421",
    printed: true,
    one(text, hint) {
      const m =
        /^(?:(?:AA|Ak\.?|A)\s?)?(?:(\d{1,2}|[ivx]+)\s?[:.,]\s?)?(\d{1,3})(?:[.:](\d{1,2}))?$/i.exec(
          text,
        );
      const volume = m && number(m[1] ?? hint.volume ?? "");
      if (!m || !volume) return null;
      return read(
        `${volume}:${m[2]}${m[3] ? `.${m[3]}` : ""}`,
        point([Number(m[2]), ...(m[3] ? [Number(m[3])] : [])], String(volume)),
      );
    },
    rest: withStart(/[:.]/g),
    short: lastPart(/[:.]/g),
  },
  {
    id: "ab",
    example: "A51/B75",
    printed: true,
    one(text) {
      const points: Point[] = [];
      const parts: string[] = [];
      for (const part of text.split(/\s*[/,=]\s*/)) {
        // The prefaces have Roman pages: `Bxvi`. They come before the rest.
        const m = /^([AB])\s?(\d{1,3}|[ivxl]+)(n)?$/i.exec(part);
        const n = m && number(m[2]);
        if (!m || n === null) return null;
        const edition = m[1].toUpperCase();
        const preface = !/^\d/.test(m[2]);
        if (points.some((p) => p.group === edition)) return null;
        points.push(point([preface ? 0 : 1, n], edition));
        parts.push(edition + (preface ? m[2].toLowerCase() : m[2]) + (m[3] ?? ""));
      }
      return points.length <= 2 ? read(parts.join("/"), ...points) : null;
    },
    rest(before, after) {
      const m = /([AB])[^/]*$/.exec(before);
      return m && /^[\divxl]+n?$/i.test(after) ? [m[1] + after] : [after];
    },
    short(before, after) {
      return before.length > 1 && !before.includes("/") && before[0] === after[0]
        ? after.slice(1)
        : after;
    },
  },
  {
    id: "at",
    example: "AT VII 25",
    printed: true,
    one(text, hint) {
      const m =
        /^(?:AT\s?)?(?:([ivx]+[ab]?|\d{1,2}[ab]?)\s?[:.,\s]\s?)?(\d{1,3})$/i.exec(text);
      const given = m?.[1] ?? hint.volume;
      if (!m || !given) return null;
      const v = /^([ivx]+|\d+)([ab]?)$/i.exec(given);
      const n = v && number(v[1]);
      if (!v || !n) return null;
      const volume = toRoman(n) + v[2].toUpperCase();
      return read(`AT ${volume} ${m[2]}`, point([Number(m[2])], volume));
    },
    rest: withStart(/ /g),
    short: lastPart(/ /g),
  },
  {
    id: "dk",
    example: "DK 22 B 12",
    printed: false,
    one(text) {
      const m = /^(?:DK\s?)?(\d{1,2})\s?([ABC])\s?(\d{1,3})([a-z])?$/i.exec(text);
      if (!m) return null;
      const type = m[2].toUpperCase();
      return read(
        `DK ${m[1]} ${type} ${m[3]}${m[4] ?? ""}`,
        point([Number(m[3]), m[4] ? m[4].charCodeAt(0) : 0], `${m[1]}${type}`),
      );
    },
    rest: withStart(/ /g),
    short: lastPart(/ /g),
  },
  {
    id: "section",
    example: "§ 243",
    printed: false,
    one(text) {
      const m =
        /^(?:§{1,2}|¶{1,2}|sec(?:tion|t?\.)?|par\.)?\s?(\d{1,4})([a-z])?$/i.exec(text);
      if (!m) return null;
      return read(
        `§ ${m[1]}${m[2] ?? ""}`,
        point([Number(m[1]), m[2] ? m[2].charCodeAt(0) : 0]),
      );
    },
    rest: (_before, after) => [after],
    short: (_before, after) => after.replace("§ ", ""),
  },
  {
    id: "decimal",
    example: "4.1212",
    printed: false,
    one(text) {
      const m = /^(\d)(?:\.(\d{1,6}))?$/.exec(text);
      if (!m) return null;
      return read(text, point([Number(m[1]), ...[...(m[2] ?? "")].map(Number)]));
    },
    rest: (_before, after) => [after],
    short: (_before, after) => after,
  },
  {
    id: "book",
    example: "2.37.1",
    printed: false,
    one: (text) => dotted(text, 2, 4),
    rest: withStart(/\./g),
    short: lastPart(/\./g),
  },
  {
    id: "summa",
    example: "I-II, q. 94, a. 2",
    printed: false,
    one(text) {
      const m =
        /^(?:ST\s)?(III|I{1,2}(?:\s?-\s?I{1,2})?|Ia(?:\s?IIae)?|IIa\s?IIae|IIIa|Suppl\.?)[\s.,]*q?[\s.]*(\d{1,3})(?:[\s.,]*a?[\s.]*(\d{1,2}))?(?:[\s.,]*((?:ad\s?\d+)|(?:s\.?\s?c\.?)|(?:co?r?p?\.?)))?$/i.exec(
          text,
        );
      if (!m) return null;
      const part = m[1]
        .toUpperCase()
        .replace(/\s/g, "")
        .replace(/^IAIIAE$/, "I-II")
        .replace(/^IIAIIAE$/, "II-II")
        .replace(/A$/, "")
        .replace(/^SUPPL\.?$/, "Suppl.");
      const tail = m[4]?.toLowerCase().replace(/\s/g, "");
      const end = !tail
        ? ""
        : tail.startsWith("ad")
          ? `ad ${tail.slice(2)}`
          : tail.startsWith("s")
            ? "s.c."
            : "co.";
      return read(
        [part, `q. ${m[2]}`, m[3] ? `a. ${m[3]}` : "", end].filter(Boolean).join(", "),
        point([Number(m[2]), ...(m[3] ? [Number(m[3])] : [])], part),
      );
    },
    rest: withStart(/[aq]\. /g),
    short: lastPart(/[aq]\. /g),
  },
  {
    id: "act",
    example: "3.1.56",
    printed: false,
    one: (text) => dotted(text, 2, 3),
    rest: withStart(/\./g),
    short: lastPart(/\./g),
  },
  {
    id: "verse",
    example: "John 13:34",
    printed: false,
    one(text) {
      const m =
        /^((?:[1-4]\s?|I{1,3}\s)?\p{L}[\p{L}\p{M}'’.]*(?:\s\p{L}[\p{L}\p{M}'’.]*){0,3})?\s?(\d{1,3})(?:\s?[:.,]\s?(\d{1,3})([a-c])?)?$/u.exec(
          text,
        );
      if (!m || (!m[3] && !m[1])) return null;
      const book = m[1] ? m[1].replace(/^(\d)(?=\p{L})/u, "$1 ").trim() : "";
      return read(
        `${book ? `${book} ` : ""}${m[2]}${m[3] ? `:${m[3]}${m[4] ?? ""}` : ""}`,
        point([Number(m[2]), ...(m[3] ? [Number(m[3])] : [])], book.toLowerCase()),
      );
    },
    rest: withStart(/:|\s(?=\d)/g),
    short: lastPart(/:|\s(?=\d)/g),
  },
];

function toRoman(n: number): string {
  let out = "";
  for (const [mark, value] of [
    ["X", 10],
    ["IX", 9],
    ["V", 5],
    ["IV", 4],
    ["I", 1],
  ] as const)
    while (n >= value) {
      out += mark;
      n -= value;
    }
  return out;
}

export const SCHEMES: readonly Scheme[] = SCHEME_LIST;

export const isScheme = (id: string): id is SchemeId =>
  SCHEME_LIST.some((scheme) => scheme.id === id);

export const schemeOf = (id: SchemeId): Scheme =>
  SCHEME_LIST.find((scheme) => scheme.id === id)!;

/**
 * Which of two points comes first: below 0 when `a` does, 0 when one is the other or holds
 * it (`514` and `514a`), null when they don't compare.
 */
export function compare(a: Point, b: Point): number | null {
  if (a.group !== b.group) return null;
  for (let i = 0; i < Math.min(a.at.length, b.at.length); i++)
    if (a.at[i] !== b.at[i]) return a.at[i] - b.at[i];
  return 0;
}

const DASH = /[-‐‑‒–—]{1,2}/g;

/** One place or a range: `514a`, `518c–d`, `A51/B75`. */
function span(scheme: Scheme, text: string, hint: WorkHint): Passage | null {
  const whole = scheme.one(text, hint);
  if (whole)
    return { text: whole.text, spans: whole.points.map((p) => ({ from: p, to: p })) };
  for (const dash of text.matchAll(DASH)) {
    const from = scheme.one(text.slice(0, dash.index).trim(), hint);
    if (!from) continue;
    const after = text.slice(dash.index + dash[0].length).trim();
    // `1.1–2.3` ends at 2.3, not at 1.2.3: an end as deep as the start comes first.
    const depth = (r: Read | null) => r?.points[0].at.length;
    const ends = scheme.rest(from.text, after).map((end) => scheme.one(end, hint));
    for (const to of [
      ...ends.filter((end) => depth(end) === depth(from)),
      ...ends.filter((end) => depth(end) !== depth(from)),
    ]) {
      if (!to || to.points.length !== from.points.length) continue;
      const spans = from.points.map((p, i) => ({ from: p, to: to.points[i] }));
      if (!spans.every((s) => (compare(s.from, s.to) ?? 1) < 0)) continue;
      const short = scheme.short(from.text, to.text);
      return {
        text:
          scheme.id === "section" ? `§${from.text}–${short}` : `${from.text}–${short}`,
        spans,
      };
    }
  }
  return null;
}

/**
 * Reads a passage as someone wrote it: one place, a range or a list with commas or
 * semicolons. Null when it isn't one, as `p. 12`.
 */
export function readPassage(
  id: SchemeId,
  text: string,
  hint: WorkHint = {},
): Passage | null {
  const scheme = schemeOf(id);
  const clean = text.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!clean || clean.length > 120) return null;
  const whole = span(scheme, clean, hint);
  if (whole) return whole;
  const parts = clean.split(/\s*[,;]\s*/);
  if (parts.length < 2) return null;
  const passages: Passage[] = [];
  let before = "";
  for (const part of parts) {
    // `514a, c` is 514a and 514c.
    const read = [part, ...(before ? scheme.rest(before, part) : [])]
      .map((candidate) => span(scheme, candidate, hint))
      .find(Boolean);
    if (!read) return null;
    passages.push(read);
    before = read.text.split("–")[0];
  }
  return {
    text: passages.map((p) => p.text).join(", "),
    spans: passages.flatMap((p) => p.spans),
  };
}

/** Whether a passage holds a point, or the point holds it. */
export const covers = (passage: Passage, at: Point): boolean =>
  passage.spans.some((s) => {
    const from = compare(s.from, at);
    const to = compare(at, s.to);
    return from !== null && to !== null && from <= 0 && to <= 0;
  });

/** Whether a passage says what it is in by itself, as `John 13:34` and `DK 22 B 12` do. */
export const standsAlone = (id: SchemeId, text: string): boolean =>
  id === "dk" || (id === "verse" && /\p{L}/u.test(text.replace(/[a-c]$/, "")));
