import { currentLanguage, t } from "@scholarkit/i18n";
import { lengthOf } from "./format";
import type { Recording } from "./server";
import { secondsOf } from "./transcript";

/** The phone's tabs: recording, and the recordings on the phone and in the account. */
export type PhoneTab = "record" | "recordings";

/** How a recording in the account stands, as the phone's list says it. */
export type PhoneStatus = "transcribing" | "to-check" | "checked" | "failed";

export function phoneStatus(recording: Recording): PhoneStatus {
  switch (recording.status) {
    case "uploading":
    case "transcribing":
      return "transcribing";
    case "done":
      return "to-check";
    case "checked":
      return "checked";
    default:
      return "failed";
  }
}

export function statusLabel(status: PhoneStatus): string {
  switch (status) {
    case "transcribing":
      return t("Transcribing");
    case "to-check":
      return t("To check");
    case "checked":
      return t("Checked");
    default:
      return t("Couldn't transcribe");
  }
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/**
 * When something was recorded, as a list says it: "Today 14:05" (or "Today" for a day without
 * a time), "Yesterday", "8 Jan".
 */
export function whenLabel(
  at: Date,
  { now = new Date(), time = true, language = currentLanguage() } = {},
): string {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(at, now))
    return time
      ? t("Today {time}", {
          time: at.toLocaleTimeString(language, { hour: "numeric", minute: "2-digit" }),
        })
      : t("Today");
  if (sameDay(at, yesterday)) return t("Yesterday");
  return at.toLocaleDateString(language, {
    day: "numeric",
    month: "short",
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** The day a recording was made: the day given for it (yyyy-mm-dd, on this phone's clock), or when it was sent. */
export function recordedAt(recording: Recording): Date {
  const day = recording.recorded?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return day
    ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
    : new Date(recording.createdAt);
}

/** The line under a recording's name: "Yesterday · 55 min · Thesis interviews". */
export function recordingLine(recording: Recording, now = new Date()): string {
  return [
    whenLabel(recordedAt(recording), { now, time: !recording.recorded }),
    lengthOf(recording.seconds),
    recording.binder?.name,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The account's recordings, newest first. */
export const newestFirst = (recordings: Recording[]): Recording[] =>
  [...recordings].sort(
    (a, b) =>
      recordedAt(b).getTime() - recordedAt(a).getTime() ||
      b.createdAt.localeCompare(a.createdAt),
  );

/** A moment marked while recording. */
export interface MarkedMoment {
  /** Its time as the notes write it: 12:30. */
  at: string;
  /** What was typed with it; empty when nothing was. */
  label: string;
}

/**
 * The moments marked while recording, from the list Rapport writes in the interview's notes
 * (apps/api/src/rapport.ts, marksSource): each turn's time with the marks that fall in it.
 */
export function marksIn(notes: string): Map<number, MarkedMoment[]> {
  const found = new Map<number, MarkedMoment[]>();
  const time = String.raw`\d{1,2}:\d{2}(?::\d{2})?`;
  const line = new RegExp(
    String.raw`^- \[(${time})\]\([^)\s]*#t=(${time})&highlight=[A-Za-z0-9]+\)[ \t]*(.*)`,
    "gm",
  );
  for (const match of notes.matchAll(line)) {
    const turn = secondsOf(match[2]!);
    found.set(turn, [
      ...(found.get(turn) ?? []),
      { at: match[1]!, label: match[3]!.trim() },
    ]);
  }
  return found;
}
