import { useEffect, useRef } from "react";

/**
 * Keeping what a page lists up to date without a refresh: the server says over one WebSocket
 * that something changed (apps/api/src/signals.ts), and the page reads it again. Browser only.
 */

/**
 * What can change: Rapport's recordings, the projects the account can open, its tasks, or its
 * notifications.
 */
export type AccountChange = "recordings" | "projects" | "tasks" | "notifications";

/** On the page's own host, which passes /api/* on to the API. */
const PATH = "/api/signals";
/** The server's close code for a page that isn't signed in. */
const NOT_SIGNED_IN = 4401;
/** Signals this close together are read once. */
const GATHER_MS = 150;
const FIRST_RETRY_MS = 1_000;
const LAST_RETRY_MS = 60_000;
/** A connection up this long was a good one: the next retry is a quick one again. */
const STEADY_MS = 10_000;

interface Listener {
  changes: readonly AccountChange[];
  read: () => void;
}

const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let failures = 0;
/** A connection failed or closed: what changed until the next one is up wasn't heard. */
let missed = false;
let wasHidden = false;

const hidden = () => document.visibilityState === "hidden";

function tell(change?: AccountChange) {
  // A hidden page reads everything when the reader is back.
  if (hidden()) return;
  for (const listener of listeners)
    if (!change || listener.changes.includes(change)) listener.read();
}

function connect() {
  clearTimeout(retry);
  retry = undefined;
  if (socket || listeners.size === 0) return;
  const url = new URL(PATH, window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const mine = new WebSocket(url);
  socket = mine;
  let readyAt = 0;
  mine.onmessage = (event: MessageEvent) => {
    const message = JSON.parse(String(event.data)) as {
      ready?: true;
      changed?: AccountChange;
    };
    if (message.changed) tell(message.changed);
    if (!message.ready) return;
    readyAt = Date.now();
    if (missed) tell();
    missed = false;
  };
  mine.onclose = (event: CloseEvent) => {
    if (socket !== mine) return;
    socket = null;
    missed = true;
    // Signed out: tried again when the reader comes back to the page.
    if (event.code === NOT_SIGNED_IN) return;
    if (readyAt && Date.now() - readyAt >= STEADY_MS) failures = 0;
    const wait = Math.min(LAST_RETRY_MS, FIRST_RETRY_MS * 2 ** failures++);
    // Spread out, so pages don't all come back at once after a deploy.
    retry = setTimeout(connect, wait * (0.5 + Math.random() / 2));
  };
}

function onVisibility() {
  if (hidden()) {
    wasHidden = true;
    return;
  }
  if (!wasHidden) return;
  wasHidden = false;
  tell();
  failures = 0;
  connect();
}

/**
 * Calls `read` when one of these changed on the server, when the reader comes back to the page,
 * and when a lost connection is up again. One connection serves the whole page. Returns how to
 * stop.
 */
export function onAccountChange(
  changes: readonly AccountChange[],
  read: () => unknown,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reading = false;
  let again = false;
  let stopped = false;
  // One at a time: an older answer never lands on top of a newer one.
  const run = async () => {
    timer = undefined;
    if (stopped) return;
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    try {
      await read();
    } catch {
      // The page keeps what it shows; the next signal reads it again.
    }
    reading = false;
    if (again) {
      again = false;
      void run();
    }
  };
  const listener: Listener = {
    changes,
    read: () => {
      timer ??= setTimeout(() => void run(), GATHER_MS);
    },
  };
  if (listeners.size === 0) {
    wasHidden = hidden();
    document.addEventListener("visibilitychange", onVisibility);
  }
  listeners.add(listener);
  connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    if (!listeners.delete(listener) || listeners.size > 0) return;
    document.removeEventListener("visibilitychange", onVisibility);
    clearTimeout(retry);
    failures = 0;
    missed = false;
    const last = socket;
    socket = null;
    last?.close();
  };
}

/** onAccountChange for as long as the component shows; always calls the latest `read`. */
export function useAccountChanges(
  changes: readonly AccountChange[],
  read: () => unknown,
): void {
  const key = changes.join(" ");
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });
  useEffect(
    () => onAccountChange(key.split(" ") as AccountChange[], () => latest.current()),
    [key],
  );
}
