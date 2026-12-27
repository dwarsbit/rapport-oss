import { t } from "@scholarkit/i18n";
import { formatProperties, parseProperties } from "@scholarkit/editor/lib/properties";
import { frontMatterOf } from "./binder-doc";
import {
  clock,
  oneLine,
  readTranscript,
  secondsOf,
  speakersIn,
  timeWithin,
  writeTranscript,
  type Turn,
} from "./transcript";

/**
 * Changes to who says what in a transcript: a turn given to another speaker, split, joined or
 * timed again. Binder finds a highlight by the time its turn starts, and the marks made while
 * recording link to that time, so a change writes the interview's other files along
 * (apps/binder/docs/format.md).
 */
export type TurnChange =
  | { kind: "speaker"; index: number; speaker: string }
  /** `at` is a place in the turn's words: what comes after it is a turn of its own. */
  | { kind: "split"; index: number; at: number }
  /** The words from `from` to `to` are a turn of their own, by another speaker. */
  | { kind: "part"; index: number; from: number; to: number; speaker: string }
  /** The turn at `index` goes on the end of the one above it. */
  | { kind: "join"; index: number }
  | { kind: "time"; index: number; time: number };

/** What a change did, in a few words beside its Undo. */
export function changeLabel(change: TurnChange): string {
  switch (change.kind) {
    case "speaker":
      return t("Turn given to {speaker}", { speaker: speakerName(change.speaker) });
    case "part":
      return t("Words given to {speaker}", { speaker: speakerName(change.speaker) });
    case "split":
      return t("Turn split in two");
    case "join":
      return t("Turns joined");
    case "time":
      return t("Turn starts at {time}", { time: clock(change.time) });
  }
}

/** The files of a binder that a change writes: path → its new text. */
export type Writes = Record<string, string>;

/** Where a turn's words went: from this place in them on, to the turn that starts at `time`. */
interface Part {
  from: number;
  time: number;
}

/** A turn that changed, with where its words are now. */
interface Moved {
  turn: Turn;
  /** In the order of the words; the first starts at 0. */
  parts: Part[];
  /** Another turn starts in the same second, so its time alone doesn't tell them apart. */
  shared: boolean;
}

/** A speaker's name as a transcript can hold it. */
export const speakerName = (name: string) =>
  oneLine(name.replace(/\*/g, ""))
    .slice(0, 80)
    .replace(/[:\s]+$/, "");

/**
 * A name for each turn that stays the same while turns come and go around it, so what is typed
 * in one stays with it: its time, and which one it is of those that start in the same second.
 */
export function turnKeys(turns: Turn[]): string[] {
  const seen = new Map<number | null, number>();
  return turns.map((turn) => {
    const nth = seen.get(turn.time) ?? 0;
    seen.set(turn.time, nth + 1);
    return `${turn.time ?? "text"}-${nth}`;
  });
}

/** Whether a turn can be joined to the one above it. */
export const canJoin = (turns: Turn[], index: number) =>
  turns[index]?.time != null && turns[index - 1]?.time != null;

/** Whether a turn can start at a time: after the turn above it and before the one below. */
export function canStartAt(turns: Turn[], index: number, time: number): boolean {
  const turn = turns[index];
  if (!turn || turn.time === null || turn.time === time) return false;
  const above = turns.slice(0, index).findLast((one) => one.time !== null);
  const below = turns.slice(index + 1).find((one) => one.time !== null);
  return time >= 0 && (!above || time > above.time!) && (!below || time < below.time!);
}

/** The place in a turn's words as they are kept, on one line, of a place in them as typed. */
export const placeIn = (typed: string, at: number) =>
  typed.slice(0, at).replace(/\s+/g, " ").trimStart().length;

/** The whole words a selection touches, or null when it holds none. */
export function wordsAround(
  text: string,
  from: number,
  to: number,
): { from: number; to: number } | null {
  if (!text.slice(from, to).trim()) return null;
  while (/\s/.test(text[from]!)) from++;
  while (/\s/.test(text[to - 1]!)) to--;
  while (from > 0 && !/\s/.test(text[from - 1]!)) from--;
  while (to < text.length && !/\s/.test(text[to]!)) to++;
  return { from, to };
}

/**
 * What a change to the turns of an interview writes, in all of the binder's files. Nothing when
 * the change can't be made, such as a split with no words on one side. `seconds` is how long the
 * recording lasts.
 */
export function changeTurns(
  pages: Record<string, string>,
  itemPath: string,
  change: TurnChange,
  seconds?: number,
): Writes {
  const stem = itemPath.replace(/\.md$/i, "");
  const path = `${stem}.transcript.md`;
  const source = pages[path];
  if (source === undefined) return {};
  const transcript = readTranscript(source);
  const before = transcript.turns;
  const made = apply(before, change, seconds);
  if (!made) return {};

  const writes: Writes = {
    [path]: writeTranscript({ ...transcript, turns: made.turns }),
  };
  const item = pages[itemPath];
  if (item !== undefined) writes[itemPath] = withSpeakers(item, before, made.turns);

  if (made.moved) {
    const highlights = `${stem}.highlights.md`;
    const places = new Map<string, number>();
    if (pages[highlights] !== undefined)
      writes[highlights] = moveHighlights(pages[highlights], made.moved, places);
    const file = path.slice(path.lastIndexOf("/") + 1);
    for (const [page, text] of Object.entries(pages)) {
      if (page === path || page === highlights) continue;
      writes[page] = moveLinks(writes[page] ?? text, file, made.moved, places);
    }
  }
  for (const [page, text] of Object.entries(writes))
    if (text === pages[page]) delete writes[page];
  return writes;
}

function apply(
  turns: Turn[],
  change: TurnChange,
  seconds?: number,
): { turns: Turn[]; moved?: Moved } | null {
  const { index } = change;
  const turn = turns[index];
  if (!turn || turn.time === null) return null;
  const time = turn.time;
  const text = oneLine(turn.text);
  const shared = turns.some((one) => one !== turn && one.time === time);
  const replaced = (...by: Turn[]) => [
    ...turns.slice(0, index),
    ...by,
    ...turns.slice(index + 1),
  ];

  /** The turn cut at places in its words, each piece by its own speaker. */
  const cut = (pieces: { from: number; speaker: string }[]) => {
    const made: Turn[] = [];
    const parts: Part[] = [];
    for (const [nth, { from, speaker }] of pieces.entries()) {
      const words = text.slice(from, pieces[nth + 1]?.from).trim();
      if (!words) continue;
      const starts = made.length
        ? Math.max(made.at(-1)!.time!, timeWithin(turns, index, from, seconds))
        : time;
      made.push({ time: starts, speaker, text: words });
      parts.push({ from: parts.length ? from : 0, time: starts });
    }
    return { turns: replaced(...made), moved: { turn, parts, shared }, made };
  };

  switch (change.kind) {
    case "speaker": {
      const speaker = speakerName(change.speaker);
      if (!speaker || speaker === turn.speaker) return null;
      return { turns: replaced({ ...turn, speaker }) };
    }
    case "split": {
      const { made, ...result } = cut([
        { from: 0, speaker: turn.speaker },
        { from: change.at, speaker: turn.speaker },
      ]);
      return made.length === 2 ? result : null;
    }
    case "part": {
      const speaker = speakerName(change.speaker);
      const words = wordsAround(text, change.from, change.to);
      if (!speaker || !words || speaker === turn.speaker) return null;
      const { made, ...result } = cut([
        { from: 0, speaker: turn.speaker },
        { from: words.from, speaker },
        { from: words.to, speaker: turn.speaker },
      ]);
      return made.length ? result : null;
    }
    case "join": {
      const above = turns[index - 1];
      if (!above || !canJoin(turns, index)) return null;
      const joined = { ...above, text: oneLine(`${above.text} ${text}`) };
      return {
        turns: [...turns.slice(0, index - 1), joined, ...turns.slice(index + 1)],
        moved: { turn, parts: [{ from: 0, time: above.time! }], shared },
      };
    }
    case "time":
      if (!canStartAt(turns, index, change.time)) return null;
      return {
        turns: replaced({ ...turn, time: change.time }),
        moved: { turn, parts: [{ from: 0, time: change.time }], shared },
      };
  }
}

/**
 * The item with its `speakers` as they are now: a new one is added, one whose last turn went is
 * taken out. A name that had no turns before, such as one added by hand in Binder, stays; so does
 * an item without the property.
 */
function withSpeakers(item: string, before: Turn[], after: Turn[]): string {
  const front = frontMatterOf(item);
  const line = /^speakers:.*$/m.exec(front)?.[0];
  const property = line ? parseProperties(line)[0] : undefined;
  if (!line || property?.kind !== "list") return item;
  const had = speakersIn(before);
  const has = speakersIn(after);
  const names = property.value.filter(
    (name) => has.includes(name) || !had.includes(name),
  );
  for (const name of has)
    if (!had.includes(name) && !names.includes(name)) names.push(name);
  if (names.join("\n") === property.value.join("\n")) return item;
  // The front matter comes first, so this is its line.
  return item.replace(line, () => formatProperties([{ ...property, value: names }]));
}

const TIME = String.raw`\d{1,2}:\d{2}(?::\d{2})?`;
/** A highlight in a transcript: its category, its time, what is before its words, them, the links after them and its id. */
const HIGHLIGHT = new RegExp(
  String.raw`^([-*] \*\*)([A-Za-z]+)(\*\* · t\. )(${TIME})((?: · [^“]*)? · “)(.*)(”(?: · (?:\[\[[^\]]+\]\][ \t]*)+)? \^)([A-Za-z0-9]+)([ \t]*)$`,
);

function newId(taken: Set<string>): string {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 8).padEnd(6, "0");
    if (taken.has(id)) continue;
    taken.add(id);
    return id;
  }
}

/**
 * The highlights of a turn whose words moved, each with the part that has its words; `places`
 * gets the new time of each that moved. One that runs on from one part into the next becomes a
 * highlight in each, on the same topics.
 */
function moveHighlights(
  source: string,
  { turn, parts, shared }: Moved,
  places: Map<string, number>,
): string {
  const text = oneLine(turn.text);
  const taken = new Set(
    [...source.matchAll(/\^([A-Za-z0-9]+)[ \t]*$/gm)].map((m) => m[1]!),
  );
  return source
    .split("\n")
    .flatMap((line) => {
      const found = HIGHLIGHT.exec(line.replace(/\r$/, ""));
      if (!found || secondsOf(found[4]!) !== turn.time) return [line];
      const [, bullet, category, label, , between, quote, links, id, rest] = found;
      const words = oneLine(quote!);
      const at = text.indexOf(words);
      // Not this turn's, or its words were corrected since: with the turn's first part.
      if (at < 0 && shared) return [line];
      const pieces = parts.flatMap(({ from, time }, nth) => {
        if (at < 0) return nth === 0 ? [{ time, words }] : [];
        const start = Math.max(at, from);
        const end = Math.min(at + words.length, parts[nth + 1]?.from ?? Infinity);
        const piece = text.slice(start, end).trim();
        return start < end && piece ? [{ time, words: piece }] : [];
      });
      return pieces.map((piece, nth) => {
        if (nth === 0) {
          if (piece.time !== turn.time) places.set(id!, piece.time);
          return `${bullet}${category}${label}${clock(piece.time)}${between}${piece.words}${links}${id}${rest}`;
        }
        // An event stands on the timeline once: its date and title stay with the first.
        const kind = category === "Event" ? "Quote" : category;
        return `${bullet}${kind}${label}${clock(piece.time)} · “${piece.words}${links}${newId(taken)}${rest}`;
      });
    })
    .join("\n");
}

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** A page with its links to the transcript at the times the turns now start. */
function moveLinks(
  source: string,
  file: string,
  { turn, parts, shared }: Moved,
  places: Map<string, number>,
): string {
  if (!source.includes("#t=")) return source;
  const link = new RegExp(
    String.raw`(\]\()([^()\s#]+)(#t=)(${TIME})((?:&[^)\s]*)?\))`,
    "g",
  );
  return source.replace(
    link,
    (whole, open: string, href: string, key: string, time: string, rest: string) => {
      if (secondsOf(time) !== turn.time) return whole;
      if (decoded(href.slice(href.lastIndexOf("/") + 1)) !== file) return whole;
      const id = /&highlight=([A-Za-z0-9]+)/.exec(rest)?.[1];
      // Without a highlight, the link is to the turn: it follows the turn's first words.
      const next = id ? places.get(id) : shared ? undefined : parts[0]!.time;
      return next === undefined ? whole : `${open}${href}${key}${clock(next)}${rest}`;
    },
  );
}
