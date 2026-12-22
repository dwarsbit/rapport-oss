import { t } from "@scholarkit/i18n";
import type { NewRecording, Recording } from "./server";
import type { PhoneRecording, RecordedPart, RecorderMark } from "./recorder";

/**
 * The recordings waiting on the phone to be sent. Transcribe now puts a recording here; the phone sends
 * it as soon as it can, one part at a time, and tries again after a lost connection. A recording
 * leaves the phone only once every part is transcribed: when that fails, the server drops its
 * audio, and the phone has the only copy. The list is kept in the web view's storage, so a
 * recording on its way goes on after the app is closed and opened again.
 */

/** What Transcribe asked for. */
export interface SendDetails {
  name: string;
  /** A binder of the account; null: the default one, which the first recording makes. */
  binder: string | null;
  /** The name of a new binder to make, in place of `binder`. */
  newBinder?: string | null;
  language: string | null;
  speakers: string[];
  terms: string[];
  keep: boolean;
  /** The day it was recorded, YYYY-MM-DD. */
  recorded: string | null;
}

/** A part on its way: the server's recording, once made, and whether its audio arrived. */
export interface SendingPart extends RecordedPart {
  remote?: string;
  sent?: boolean;
  /** Its audio arrived, but couldn't be transcribed: the server has it no more. */
  failed?: boolean;
}

export interface Sending {
  /** The recording on the phone: the recorder's id, or the id of a file from Files. */
  local: string;
  from: "recorder" | "files";
  details: SendDetails;
  parts: SendingPart[];
  marks: RecorderMark[];
  /** Tries that failed in a row; the next waits longer. */
  tries: number;
  /** When to try again, in milliseconds since 1970; 0: now. */
  next: number;
  /** Set when the server refused it: it waits until it is sent again by hand. */
  refused?: string | null;
}

const KEY = "rapport.sending";

export function loadQueue(storage: Pick<Storage, "getItem"> = localStorage): Sending[] {
  try {
    const list = JSON.parse(storage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? (list as Sending[]) : [];
  } catch {
    return [];
  }
}

export function saveQueue(
  list: Sending[],
  storage: Pick<Storage, "setItem"> = localStorage,
): void {
  storage.setItem(KEY, JSON.stringify(list));
}

/** A recording put on the list, or put back on it with new details. */
export function queued(
  list: Sending[],
  recording: PhoneRecording,
  from: Sending["from"],
  details: SendDetails,
): Sending[] {
  const before = list.find((entry) => entry.local === recording.id);
  const entry: Sending = {
    local: recording.id,
    from,
    details,
    // Parts already on the server stay sent; the others go again.
    parts: recording.parts.map((part, index) => {
      const old = before?.parts[index];
      return old?.sent && !old.failed ? { ...part, ...old } : { ...part };
    }),
    marks: recording.marks,
    tries: 0,
    next: 0,
    refused: null,
  };
  return [...list.filter((other) => other.local !== recording.id), entry];
}

/**
 * What the server is told about part `index`: a recording past three hours goes in parts, each a
 * recording of its own, "Name (part 2)", with the marks that fall in it.
 */
export function partRequest(entry: Sending, index: number): NewRecording {
  const part = entry.parts[index]!;
  const start = entry.parts.slice(0, index).reduce((sum, p) => sum + p.seconds, 0);
  const end = start + part.seconds;
  const { name, binder, newBinder, ...rest } = entry.details;
  return {
    name:
      entry.parts.length > 1
        ? t("{name} (part {number})", { name, number: index + 1 })
        : name,
    ...(newBinder ? { newBinder } : { binder }),
    ...rest,
    seconds: Math.max(1, Math.ceil(part.seconds)),
    size: part.size,
    marks: entry.marks
      .filter(
        (mark) =>
          mark.seconds >= start &&
          (mark.seconds < end || index === entry.parts.length - 1),
      )
      .map((mark) => ({
        seconds: Math.max(0, Math.floor(mark.seconds - start)),
        ...(mark.label?.trim() ? { label: mark.label.trim() } : {}),
      })),
  };
}

/** How long to wait after `tries` failures: ten seconds, then longer, up to half an hour. */
export function retryDelay(tries: number): number {
  const steps = [10, 30, 120, 600, 1800];
  return steps[Math.min(Math.max(tries, 1), steps.length) - 1]! * 1000;
}

/**
 * Whether the server refused it for good, so trying again won't help until something changes:
 * a 4xx other than a timeout or too many requests.
 */
export const refusedForGood = (status: number) =>
  status >= 400 && status < 500 && status !== 408 && status !== 429;

/** Whether every part reached the server. */
export const arrived = (entry: Sending) => entry.parts.every((part) => part.sent);

/** The server's recordings of the parts that couldn't be transcribed. */
export const failedRemotes = (entry: Sending): string[] =>
  entry.parts.flatMap((part) => (part.failed && part.remote ? [part.remote] : []));

/**
 * Whether the account's list shows it in place of the phone's: every part arrived and is listed
 * there, and none failed. The phone still has its copy until the transcript is ready.
 */
export const shownInAccount = (entry: Sending, recordings: Recording[] | null) =>
  arrived(entry) &&
  !entry.parts.some((part) => part.failed) &&
  entry.parts.every((part) => recordings?.some((one) => one.id === part.remote));

/** An entry with the parts marked that the server couldn't transcribe. */
export const withFailures = (
  entry: Sending,
  statusOf: (remote: string) => Recording["status"] | undefined,
): Sending => ({
  ...entry,
  parts: entry.parts.map((part) =>
    part.sent && part.remote && statusOf(part.remote) === "failed"
      ? { ...part, failed: true }
      : part,
  ),
});

/** Whether every part is transcribed, so the phone's copy can go. */
export const transcribed = (
  entry: Sending,
  statusOf: (remote: string) => Recording["status"] | undefined,
) =>
  arrived(entry) &&
  entry.parts.every((part) => {
    const status = part.remote && statusOf(part.remote);
    return status === "done" || status === "checked";
  });

/** How much of a recording reached the server, 0 to 1, from the part being sent now. */
export function sentPart(entry: Sending, partProgress: number | undefined): number {
  const total = entry.parts.reduce((sum, part) => sum + part.size, 0) || 1;
  let done = 0;
  let current = false;
  for (const part of entry.parts) {
    if (part.sent) done += part.size;
    else if (!current) {
      done += part.size * (partProgress ?? 0);
      current = true;
    }
  }
  return Math.min(1, done / total);
}
