import { currentLanguage } from "@scholarkit/i18n";
import { useSyncExternalStore } from "react";
import { onAccountChange } from "./signals";
import type { TaskServer } from "./tasks";

/**
 * The account's notifications, the same list in every app: an invite, a comment, a deadline, a
 * plan limit (apps/api/src/notifications.ts). The server writes the words, in the app's
 * language. What is read in one app is read in all of them: a page on our hosts hears of it by
 * signal, an app of its own asks now and then.
 *
 * One list serves the whole page. `connectTasks` connects it too, so an app with the tray has
 * the bell. Work in the background is not in it: that has its own tray (tasks.ts).
 */

/** `notificationInfo` in the contracts. */
export interface NotificationInfo {
  id: string;
  group: string;
  kind: string;
  /** The app it is about, for its icon; null for the account's own. */
  app: string | null;
  title: string;
  detail: string | null;
  quote: string | null;
  /** The page that shows it, by its place in Scholarkit (`pageAddress`); null for none. */
  page: string | null;
  /** An invite: whether it can still be answered, or how it was. */
  invite: "open" | "accepted" | "declined" | "gone" | null;
  read: boolean;
  /** In the list only: no card, no count. */
  quiet: boolean;
  /** The project it is about, if any. Left out by servers from before. */
  project?: string | null;
  at: string;
}

export interface NotificationList {
  notifications: readonly NotificationInfo[];
  /** How many are unread, of all the account has. */
  unread: number;
  /** Whether there are earlier ones to load. */
  more: boolean;
  /** Whether the server answered yet: before that, nothing shows. */
  loaded: boolean;
  /** What came in while the page was open and wasn't looked at yet, the newest first. */
  fresh: readonly NotificationInfo[];
}

/** How often an app without signals asks, while it shows. */
const ASK_MS = 60_000;

const EMPTY: NotificationList = {
  notifications: [],
  unread: 0,
  more: false,
  loaded: false,
  fresh: [],
};

let server: TaskServer | null = null;
let shown: NotificationList = EMPTY;
/** What was there when the page first asked, or was looked at since: no news. */
let known: Set<string> | null = null;
/** Invites accepted here: their card stays until it is closed, to open what was joined. */
const joined = new Set<string>();
/** Shows a notification of the computer's own, in a desktop app; null in a browser and on a phone. */
let notifier: ((title: string, body: string) => void) | null = null;
/** What was there to tell of already, so that it is told of once. */
const announced = new Set<string>();
/** A burst, as after a day offline, tells of this many at most. */
const MOST_AT_ONCE = 3;
/** Whether the person isn't looking at this window. */
const away = () =>
  typeof document !== "undefined" &&
  (document.visibilityState === "hidden" || !document.hasFocus());

/** The project that is open in this window: what happens in it shows there, so it gets no card. */
let openProject: string | null = null;
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;
let again = false;

function publish(next: Omit<NotificationList, "fresh">) {
  const seen = (known ??= new Set(next.notifications.map(({ id }) => id)));
  shown = {
    ...next,
    fresh: next.notifications.filter(
      (one) =>
        (!one.read || joined.has(one.id)) &&
        !one.quiet &&
        !seen.has(one.id) &&
        // An invite is never about the open project, and has an answer to give.
        (!one.project || one.project !== openProject || one.invite !== null),
    ),
  };
  // While the window is in the background, the computer says it: the card waits in the app.
  const news = next.notifications.filter(
    (one) => !one.read && !one.quiet && !seen.has(one.id) && !announced.has(one.id),
  );
  for (const one of news) announced.add(one.id);
  if (notifier && away())
    for (const one of news.slice(0, MOST_AT_ONCE))
      notifier(one.title, one.detail ?? "");
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const currentNotifications = () => shown;

/** The account's notifications. */
export const useNotifications = (): NotificationList =>
  useSyncExternalStore(subscribe, currentNotifications, () => EMPTY);

const listPath = (from: TaskServer, before?: string) => {
  const query = new URLSearchParams({ language: from.language ?? currentLanguage() });
  if (before) query.set("before", before);
  return `/api/notifications?${query.toString()}`;
};

interface Answer {
  notifications: NotificationInfo[];
  unread: number;
  more: boolean;
}

/** Reads the list again; calls while it is being read are one more read after it. */
export function refreshNotifications(): Promise<void> {
  if (loading) {
    again = true;
    return loading;
  }
  if (!server) return Promise.resolve();
  loading = (async () => {
    do {
      again = false;
      const from: TaskServer | null = server;
      if (!from) return;
      try {
        const answer = (await from.call("GET", listPath(from))) as Answer;
        // Another account, or none, by the time the answer is in.
        if (server !== from) continue;
        // Earlier ones that were loaded stay under the newest page.
        const newest = new Set(answer.notifications.map(({ id }) => id));
        const last = answer.notifications.at(-1)?.at;
        const earlier =
          answer.more && last
            ? shown.notifications.filter((one) => !newest.has(one.id) && one.at < last)
            : [];
        publish({
          notifications: [...answer.notifications, ...earlier],
          unread: answer.unread,
          more: answer.more && (earlier.length === 0 || shown.more),
          loaded: true,
        });
      } catch {
        // Offline, signed out, or a server from before notifications: the list stays as it is.
      }
    } while (again);
  })().finally(() => (loading = null));
  return loading;
}

/** Follows the account's notifications on this server. Returns how to stop. */
export function connectNotifications(to: TaskServer): () => void {
  server = to;
  known = null;
  void refreshNotifications();
  const stops: (() => void)[] = [];
  if (to.live) stops.push(onAccountChange(["notifications"], refreshNotifications));
  else {
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      clearTimeout(timer);
      // A desktop app keeps asking in the background: it has a notification to show there.
      if (document.visibilityState === "hidden" && !notifier) return;
      timer = setTimeout(() => void refreshNotifications().then(next), ASK_MS);
    };
    const back = () => {
      if (document.visibilityState !== "hidden") void refreshNotifications();
      next();
    };
    document.addEventListener("visibilitychange", back);
    next();
    stops.push(() => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    });
  }
  return () => {
    for (const stop of stops) stop();
    if (server !== to) return;
    server = null;
    known = null;
    shown = EMPTY;
    for (const listener of listeners) listener();
  };
}

/** Loads the page of earlier notifications under what shows. */
export async function loadEarlierNotifications(): Promise<void> {
  const from = server;
  const last = shown.notifications.at(-1)?.at;
  if (!from || !last || !shown.more) return;
  const answer = (await from.call("GET", listPath(from, last))) as Answer;
  if (server !== from) return;
  const have = new Set(shown.notifications.map(({ id }) => id));
  publish({
    notifications: [
      ...shown.notifications,
      ...answer.notifications.filter((one) => !have.has(one.id)),
    ],
    unread: answer.unread,
    more: answer.more,
    loaded: true,
  });
}

/** The person looked at these (the list is open, or a card was closed): no card says so again. */
export function seenNotifications(ids?: readonly string[]) {
  if (!known) return;
  for (const id of ids ?? shown.notifications.map((one) => one.id)) known.add(id);
  publish(shown);
}

/** Marks these read, or all of them, here at once and in every other app within a second. */
export async function readNotifications(ids?: readonly string[]): Promise<void> {
  const which = new Set(
    (ids ?? shown.notifications.map((one) => one.id)).filter(
      (id) => shown.notifications.find((one) => one.id === id)?.read === false,
    ),
  );
  if (ids && which.size === 0) return;
  const counted = shown.notifications.filter(
    (one) => which.has(one.id) && !one.quiet,
  ).length;
  publish({
    ...shown,
    notifications: shown.notifications.map((one) =>
      which.has(one.id) ? { ...one, read: true } : one,
    ),
    unread: ids ? Math.max(0, shown.unread - counted) : 0,
  });
  await server
    ?.call("POST", "/api/notifications/read", ids ? { ids: [...which] } : {})
    .catch(() => {
      // Offline: the next read of the list says what the server has.
    });
}

/** Accepts or declines the invite of a notification. Rejects with why it couldn't. */
export async function answerNotification(id: string, accept: boolean): Promise<void> {
  const from = server;
  if (!from) throw new Error("No server to answer the invite");
  try {
    const query = new URLSearchParams({ language: from.language ?? currentLanguage() });
    const next = (await from.call(
      "POST",
      `/api/notifications/${encodeURIComponent(id)}/answer?${query.toString()}`,
      { accept },
    )) as NotificationInfo;
    if (server !== from) return;
    const was = shown.notifications.find((one) => one.id === id);
    if (next.invite === "accepted") joined.add(id);
    publish({
      ...shown,
      notifications: shown.notifications.map((one) => (one.id === id ? next : one)),
      unread: was && !was.read ? Math.max(0, shown.unread - 1) : shown.unread,
    });
  } catch (error) {
    // The invite may be gone: the list says how it is now.
    void refreshNotifications();
    throw error;
  }
}

/**
 * How a desktop app shows a notification of the computer's own, for what arrives while its
 * window is in the background. Returns how to take it back.
 */
export function setSystemNotifier(
  show: (title: string, body: string) => void,
): () => void {
  notifier = show;
  return () => {
    if (notifier === show) notifier = null;
  };
}

/**
 * Says which of the account's projects is open in this window, or null for none. Its
 * notifications still come into the list, without a card.
 */
export function setOpenProject(id: string | null) {
  openProject = id;
}

/** `notificationFiled` in the contracts: what only an app can find. */
export interface FoundNotification {
  kind: "source_retracted" | "calendar_changed" | "template_updated";
  /** The project it was found in; left out, the one that is open. */
  project?: string;
  /** Names the thing, so that it is told once. */
  key: string;
  title?: string;
  notice?: "retraction" | "concern";
  course?: string;
  added?: number;
  moved?: number;
}

/**
 * Puts what this app found in the account's notifications, for the person's other devices and
 * their email. Does nothing without an account or a project in it, and never throws.
 */
export function fileNotification(found: FoundNotification) {
  const to = server;
  const project = found.project ?? openProject;
  if (!to || !project) return;
  void to.call("POST", "/api/notifications/file", { ...found, project }).catch(() => {
    // Offline, or a server from before notifications: it is found again next time.
  });
}

/** For tests: no server, no notifications. */
export function forgetNotifications() {
  server = null;
  known = null;
  joined.clear();
  announced.clear();
  notifier = null;
  openProject = null;
  shown = EMPTY;
  for (const listener of listeners) listener();
}
