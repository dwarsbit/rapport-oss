import { addPluginListener, invoke } from "@tauri-apps/api/core";
import { t, tn } from "@scholarkit/i18n";

/**
 * The phone's recorder (src-tauri/recorder): the phone records, not the web view, so a recording
 * goes on with the screen locked. The page starts, pauses, marks and stops it, and hears every
 * change, also from the notification or the lock screen.
 */

/** A moment marked while recording, in seconds over every part. */
export interface RecorderMark {
  seconds: number;
  label?: string | null;
}

/** What runs now. */
export interface RecorderStatus {
  active: boolean;
  id?: string;
  name?: string;
  state?: "recording" | "paused";
  /** When it started, in milliseconds since 1970. */
  started?: number;
  seconds?: number;
  /** The part being written: a recording goes on in a new part every three hours. */
  part?: number;
  /** How loud it is now, 0 to 1. */
  level?: number;
  /** Set when a call or another app paused it. */
  pausedBy?: "interruption" | null;
  marks?: RecorderMark[];
  /** Why the last start failed. */
  failed?: string;
}

/** One file of a recording on the phone. */
export interface RecordedPart {
  path: string;
  /** audio/mp4 once wrapped as M4A, audio/aac before. */
  type: string;
  seconds: number;
  size: number;
}

/** A recording kept on the phone until it is sent. */
export interface PhoneRecording {
  id: string;
  name: string;
  started: number;
  /** interrupted: the app ended while it ran; everything up to then is kept. */
  state: "recording" | "paused" | "stopped" | "interrupted";
  seconds: number;
  parts: RecordedPart[];
  marks: RecorderMark[];
}

/** The longest part, as the server takes it (RAPPORT_MAX_SECONDS). */
export const PART_SECONDS = 3 * 60 * 60;
/** What an hour takes: mono AAC at 48 kbit/s. */
export const BYTES_PER_HOUR = (48_000 / 8) * 3600;

const call = <T>(command: string, args?: Record<string, unknown>) =>
  invoke<T>(`plugin:recorder|${command}`, args);

/** May Rapport use the microphone? Asks once when it isn't decided yet. */
export async function allowMicrophone(): Promise<boolean> {
  const now = await call<{ microphone: string }>("check_permissions");
  if (now.microphone === "granted") return true;
  const asked = await call<{ microphone: string }>("request_permissions", {
    permissions: ["microphone", "notifications"],
  });
  return asked.microphone === "granted";
}

/** The words the notification and the lock screen show, in the app's language. */
const labels = () => [
  t("Recording"),
  t("Paused"),
  t("Pause"),
  t("Resume"),
  t("Mark"),
  t("Stop"),
  t("Recording"),
];

export const recorder = {
  start: (name: string) => call<RecorderStatus>("start", { name, labels: labels() }),
  pause: () => call<RecorderStatus>("pause"),
  resume: () => call<RecorderStatus>("resume"),
  mark: (label?: string) => call<RecorderStatus>("mark", { label: label ?? null }),
  label: (index: number, label: string) =>
    call<RecorderStatus>("label", { index, label }),
  status: () => call<RecorderStatus>("status"),
  /** Stops, and answers once the parts are wrapped as M4A. */
  stop: async () =>
    (await call<{ recording?: PhoneRecording | null }>("stop")).recording ?? null,
  /** The recordings on this phone, oldest first. */
  list: async () => (await call<{ recordings: PhoneRecording[] }>("list")).recordings,
  remove: (id: string) => call<void>("remove", { id }),
  /** The bytes free on the phone. */
  room: async () => (await call<{ bytes: number }>("room")).bytes,
  /** Every change, also from the notification or the lock screen. */
  onChange: (listener: (status: RecorderStatus) => void) =>
    addPluginListener<RecorderStatus>("recorder", "state", listener),
};

/** How long there is room for on this phone: "Room for 31 hours on this phone". */
export function roomLabel(bytes: number): string {
  const hours = Math.floor(bytes / BYTES_PER_HOUR);
  if (hours < 1) return t("Room for less than an hour on this phone");
  if (hours > 99) return t("Room for more than 99 hours on this phone");
  return tn(
    hours,
    "Room for {count} hour on this phone",
    "Room for {count} hours on this phone",
  );
}

/** A timer: 42:17, or 1:02:03 from an hour. */
export function clockOf(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

/** The name a new recording gets until it is given one: "Recording 11 Jan 14:05". */
export function defaultName(at: Date, language?: string): string {
  return t("Recording {when}", {
    when: at.toLocaleString(language, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }),
  });
}
