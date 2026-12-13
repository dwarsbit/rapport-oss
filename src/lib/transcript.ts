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

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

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

/** The transcript with one turn's words changed. */
export function withText(source: string, index: number, text: string): string {
  const transcript = readTranscript(source);
  const turn = transcript.turns[index];
  if (!turn || turn.text === text) return source;
  transcript.turns[index] = { ...turn, text };
  return writeTranscript(transcript);
}

/** Who speaks, in the order they first do. */
export function speakersIn(turns: Turn[]): string[] {
  const found: string[] = [];
  for (const turn of turns)
    if (turn.speaker && !found.includes(turn.speaker)) found.push(turn.speaker);
  return found;
}

/** How long a turn lasts, for subtitles: until the next one, the last 10 seconds. */
function spans(turns: Turn[]): Array<{ turn: Turn; start: number; end: number }> {
  const timed = turns.filter((turn) => turn.time !== null);
  return timed.map((turn, index) => {
    const start = turn.time!;
    const next = timed[index + 1]?.time ?? null;
    return { turn, start, end: next !== null && next > start ? next : start + 10 };
  });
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

/** WebVTT subtitles, each speaker as a voice. */
export function asVtt(turns: Turn[]): string {
  const cues = spans(turns).map(
    ({ turn, start, end }) =>
      `${stamp(start, false)} --> ${stamp(end, false)}\n${
        turn.speaker ? `<v ${turn.speaker.replace(/>/g, "")}>` : ""
      }${turn.text}`,
  );
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

/** SubRip subtitles, the speaker before the words. */
export function asSrt(turns: Turn[]): string {
  return `${spans(turns)
    .map(
      ({ turn, start, end }, index) =>
        `${index + 1}\n${stamp(start, true)} --> ${stamp(end, true)}\n${
          turn.speaker ? `${turn.speaker}: ` : ""
        }${turn.text}`,
    )
    .join("\n\n")}\n`;
}
