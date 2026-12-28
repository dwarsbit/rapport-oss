/**
 * A transcript as Binder keeps it next to an interview (`<item>.transcript.md`,
 * apps/binder/docs/format.md): front matter, then one paragraph per turn, the time as [mm:ss] or
 * [h:mm:ss], the speaker in bold, the words.
 *
 *     [03:12] **You:** When you get a reading for a course, what do you do with it first?
 *
 * Rapport reads it to show and edit, and writes back only the turns that change, so the rest of
 * the file stays as written.
 */

export interface Turn {
  /** Seconds from the start; null for a paragraph that isn't a turn. */
  time: number | null;
  speaker: string;
  text: string;
}

export interface Transcript {
  /** The front matter, with its --- lines, or "". */
  front: string;
  turns: Turn[];
}

const FRONT = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;
const TURN = /^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*(?:\*\*(.+?):\*\*\s*)?([\s\S]*)$/;

/** Seconds from a time as written: 03:12 or 1:02:05. */
export function secondsOf(time: string): number {
  return time.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

/** A time as a transcript writes it: 03:12, or 1:02:05 from the first hour on. */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

export const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

export function readTranscript(source: string): Transcript {
  const front = FRONT.exec(source)?.[0] ?? "";
  const body = source.slice(front.length);
  const turns = body
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph): Turn => {
      const match = TURN.exec(paragraph);
      if (!match) return { time: null, speaker: "", text: paragraph };
      return {
        time: secondsOf(match[1]!),
        speaker: match[2]?.trim() ?? "",
        text: oneLine(match[3] ?? ""),
      };
    });
  return { front, turns };
}

function turnLine(turn: Turn): string {
  if (turn.time === null) return turn.text.trim();
  return [
    `[${clock(turn.time)}]`,
    turn.speaker ? `**${oneLine(turn.speaker).replace(/\*/g, "")}:**` : "",
    oneLine(turn.text),
  ]
    .filter(Boolean)
    .join(" ");
}

export function writeTranscript(transcript: Transcript): string {
  const front = transcript.front
    ? transcript.front.endsWith("\n")
      ? transcript.front
      : `${transcript.front}\n`
    : "";
  const body = transcript.turns.map(turnLine).filter(Boolean).join("\n\n");
  return `${front}${front && body ? "\n" : ""}${body}${body ? "\n" : ""}`;
}

/**
 * The transcript with one turn's words changed. `was` is the turn as it showed: when others came or
 * went before it since, it is found by its time and speaker.
 */
export function withText(
  source: string,
  index: number,
  text: string,
  was?: Pick<Turn, "time" | "speaker">,
): string {
  const transcript = readTranscript(source);
  const at = was ? findTurn(transcript.turns, index, was) : index;
  const turn = transcript.turns[at];
  if (!turn || turn.text === text) return source;
  transcript.turns[at] = { ...turn, text };
  return writeTranscript(transcript);
}

/** Where a turn is now: at `index`, or else the nearest one with its time and speaker; -1 when it went. */
export function findTurn(
  turns: Turn[],
  index: number,
  was: Pick<Turn, "time" | "speaker">,
): number {
  let found = -1;
  turns.forEach((turn, at) => {
    if (turn.time !== was.time || turn.speaker !== was.speaker) return;
    if (found < 0 || Math.abs(at - index) < Math.abs(found - index)) found = at;
  });
  return found;
}

/** Who speaks, in the order they first do. */
export function speakersIn(turns: Turn[]): string[] {
  const found: string[] = [];
  for (const turn of turns)
    if (turn.speaker && !found.includes(turn.speaker)) found.push(turn.speaker);
  return found;
}

function stamp(seconds: number, comma: boolean): string {
  const ms = Math.round(seconds * 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rest = String(ms % 1000).padStart(3, "0");
  return `${two(h)}:${two(m)}:${two(s)}${comma ? "," : "."}${rest}`;
}

/** Plain text: a line per turn, with its time and speaker. */
export function asText(turns: Turn[]): string {
  return `${turns
    .map((turn) =>
      turn.time === null
        ? turn.text
        : `[${clock(turn.time)}] ${turn.speaker ? `${turn.speaker}: ` : ""}${turn.text}`,
    )
    .join("\n\n")}\n`;
}

/** At most this many characters on a subtitle line, and two lines to a cue. */
const LINE = 42;
/** A cue holds at most this many characters, so its two lines rarely need to be uneven. */
const CUE = LINE * 2 - 8;
/** A cue shows at most this many seconds. */
const CUE_SECONDS = 7;
/** A cue shows at least this long, in seconds, where it can go with the one beside it. */
const CUE_LEAST = 1;
/** Words are read out at least this fast, in characters a second: a turn's words take no longer. */
const SLOWEST = 8;

interface Cue {
  start: number;
  end: number;
  speaker: string;
  /** The first cue of a turn by another speaker than the one before. */
  newSpeaker: boolean;
  text: string;
}

/** The sentences in a turn's words. */
function sentences(text: string): string[] {
  const words = oneLine(text);
  if (!words) return [];
  const found = [
    ...new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(words),
  ]
    .map((part) => part.segment.trim())
    .filter(Boolean);
  return found.length ? found : [words];
}

/**
 * Where to break text into two, near `target`: at a space the `fits` test accepts, after a comma
 * or a dash where there is one, so a clause stays whole. -1 when nowhere fits.
 */
function breakAt(text: string, target: number, fits: (at: number) => boolean): number {
  let space = -1;
  let clause = -1;
  const nearer = (at: number, than: number) =>
    than < 0 || Math.abs(at - target) < Math.abs(than - target);
  for (let at = 1; at < text.length; at++) {
    if (text[at] !== " " || !fits(at)) continue;
    if (nearer(at, space)) space = at;
    if (/[,;:–—]$/.test(text.slice(0, at)) && at >= target / 2 && nearer(at, clause))
      clause = at;
  }
  return clause >= 0 ? clause : space;
}

/** A sentence in parts that each fit on two lines, about as long as each other. */
function pieces(sentence: string): string[] {
  if (sentence.length <= CUE) return [sentence];
  const count = Math.ceil(sentence.length / CUE);
  const at = breakAt(sentence, sentence.length / count, (at) => at <= CUE);
  if (at < 0) return [sentence];
  return [sentence.slice(0, at), ...pieces(sentence.slice(at + 1))];
}

/** A cue's words on one line, or two of about the same length. */
function lines(text: string): string {
  if (text.length <= LINE) return text;
  const half = text.length / 2;
  let at = breakAt(text, half, (at) => at <= LINE && text.length - at - 1 <= LINE);
  if (at < 0) at = breakAt(text, half, () => true);
  return at < 0 ? text : `${text.slice(0, at)}\n${text.slice(at + 1)}`;
}

/** When a turn's words end, about: at the next turn, or sooner when that is long after them. */
function endOf(start: number, text: string, next: number | null): number {
  return Math.min(
    next !== null && next > start ? next : Infinity,
    start + Math.max(2, text.length / SLOWEST),
  );
}

/**
 * When the words of a turn from `at` on are said, in whole seconds. A transcript keeps only when
 * each turn starts, so its time is shared out by the length of its words, as for subtitles; it is
 * after the turn's start and before the next turn where there is a second for it.
 */
export function timeWithin(
  turns: Turn[],
  index: number,
  at: number,
  seconds?: number,
): number {
  const turn = turns[index]!;
  const start = turn.time ?? 0;
  const text = oneLine(turn.text);
  const next =
    turns.slice(index + 1).find((later) => later.time !== null)?.time ??
    (seconds && seconds > start ? seconds : null);
  const about = Math.round(
    start + ((endOf(start, text, next) - start) * at) / Math.max(1, text.length),
  );
  const latest = next === null ? Infinity : Math.max(start, next - 1);
  return Math.min(Math.max(about, start + 1), latest);
}

/** Parts of a turn, with one that would be gone too soon put with the part after or before it. */
function readable(parts: string[], seconds: number): string[] {
  const total = parts.reduce((sum, part) => sum + part.length, 0) || 1;
  const found = [...parts];
  for (let at = 0; at < found.length; at++) {
    if ((seconds * found[at]!.length) / total >= CUE_LEAST) continue;
    const fits = (first?: string, second?: string) =>
      first !== undefined &&
      second !== undefined &&
      first.length + 1 + second.length <= CUE;
    const from = fits(found[at], found[at + 1])
      ? at
      : fits(found[at - 1], found[at])
        ? at - 1
        : -1;
    if (from < 0) continue;
    found.splice(from, 2, `${found[from]} ${found[from + 1]}`);
    at = from;
  }
  return found;
}

/**
 * The turns as subtitle cues: a sentence each, or part of a long one, at most two lines and a
 * few seconds. A transcript keeps only when each turn starts, so the cues share out a turn's time
 * by the length of their words.
 */
function cues(turns: Turn[], seconds?: number): Cue[] {
  const timed = turns.filter((turn) => turn.time !== null && oneLine(turn.text));
  const found: Cue[] = [];
  timed.forEach((turn, index) => {
    const start = turn.time!;
    const text = oneLine(turn.text);
    const next =
      timed[index + 1]?.time ?? (seconds && seconds > start ? seconds : null);
    const end = endOf(start, text, next);
    // Short sentences share a cue while they fit on one line.
    const short: string[] = [];
    for (const piece of sentences(text).flatMap(pieces)) {
      const last = short[short.length - 1];
      if (last !== undefined && last.length + 1 + piece.length <= LINE)
        short[short.length - 1] = `${last} ${piece}`;
      else short.push(piece);
    }
    const parts = readable(short, end - start);
    const total = parts.reduce((sum, part) => sum + part.length, 0) || 1;
    let at = start;
    parts.forEach((part, place) => {
      const share = ((end - start) * part.length) / total;
      found.push({
        start: at,
        end: Math.min(at + share, at + CUE_SECONDS),
        speaker: turn.speaker,
        newSpeaker: place === 0 && timed[index - 1]?.speaker !== turn.speaker,
        text: part,
      });
      at += share;
    });
  });
  return found;
}

/**
 * WebVTT subtitles, each speaker as a voice. `seconds` is how long the recording lasts: the last
 * turn ends there at most.
 */
export function asVtt(turns: Turn[], seconds?: number): string {
  const all = cues(turns, seconds).map(
    (cue) =>
      `${stamp(cue.start, false)} --> ${stamp(cue.end, false)}\n${
        cue.speaker ? `<v ${cue.speaker.replace(/>/g, "")}>` : ""
      }${lines(cue.text)}`,
  );
  return `WEBVTT\n\n${all.join("\n\n")}\n`;
}

/**
 * SubRip subtitles. With more than one speaker, the speaker's name starts the first cue each
 * time another speaker takes over.
 */
export function asSrt(turns: Turn[], seconds?: number): string {
  const named = speakersIn(turns).length > 1;
  return `${cues(turns, seconds)
    .map(
      (cue, index) =>
        `${index + 1}\n${stamp(cue.start, true)} --> ${stamp(cue.end, true)}\n${lines(
          named && cue.newSpeaker && cue.speaker
            ? `${cue.speaker}: ${cue.text}`
            : cue.text,
        )}`,
    )
    .join("\n\n")}\n`;
}
