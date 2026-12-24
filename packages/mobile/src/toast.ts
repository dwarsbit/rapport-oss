import { haptic } from "./haptics";

/** A short message at the foot of the screen. */
export interface ToastMessage {
  /** Counts up, so the same words twice show twice. */
  id: number;
  text: string;
  /** Something failed: it stays longer and is read out at once. */
  failed: boolean;
  /** Takes the step back; the message shows an Undo button for it. */
  undo?: () => void;
}

let shown: ToastMessage | null = null;
let count = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const tell = () => listeners.forEach((listener) => listener());

/** How long a message stays: longer with a button to reach, or when it says what went wrong. */
const stay = (message: ToastMessage) => (message.undo || message.failed ? 6000 : 2800);

/**
 * Shows a short message at the foot of the screen, in place of the one that was there. It goes
 * away by itself. With `undo` it has an Undo button; `failed` says something went wrong.
 */
export function toast(
  text: string,
  { undo, failed = false }: { undo?: () => void; failed?: boolean } = {},
): void {
  shown = { id: ++count, text, failed, undo };
  clearTimeout(timer);
  timer = setTimeout(dismissToast, stay(shown));
  if (failed) haptic("error");
  tell();
}

/** Takes the message away now. */
export function dismissToast(): void {
  clearTimeout(timer);
  if (!shown) return;
  shown = null;
  tell();
}

export const shownToast = (): ToastMessage | null => shown;

export function subscribeToast(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
