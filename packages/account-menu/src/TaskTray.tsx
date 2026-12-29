import { formatNumber, t, tn } from "@scholarkit/i18n";
import { useEffect, useId, useRef, useState } from "react";
import { pageAddress } from "./addresses";
import { AppIcon } from "./AppSwitcher";
import type { MenuTranslator } from "./format";
import {
  inviteState,
  InviteButtons,
  NotificationIcon,
  openNotificationPage,
  setPageOpener,
} from "./NotificationBell";
import {
  readNotifications,
  seenNotifications,
  useNotifications,
  type NotificationInfo,
} from "./notifications";
import { taskText } from "./task-texts";
import {
  dismissTask,
  isHeld,
  isRunning,
  putOff,
  stopTask,
  tryTaskAgain,
  useTaskList,
  type TaskApp,
  type TaskInfo,
} from "./tasks";

export interface TaskTrayProps {
  /** The app this is. */
  app: TaskApp | "account";
  /**
   * Opens the result of one of this app's tasks. False when it isn't in what is open here, such as
   * another project: its address opens then. Rejects with why it can't be shown.
   */
  onOpen?: (task: TaskInfo) => boolean | Promise<boolean>;
  /** Opens another page of Scholarkit by its path (`pageAddress`); without it, a new tab. */
  openPage?: (path: string) => void;
  /** Only this app's tasks: a phone app can't open the other apps' results. */
  own?: boolean;
  /** Whether what the address names is open, so a task in the address (`?task=`) can open. */
  ready?: boolean;
  /** For pages that translate per request; the apps leave it out and get the active language. */
  translator?: MenuTranslator;
}

const ACTIVE: MenuTranslator = { t, tn, formatNumber };

const ICON = {
  width: 14,
  height: 14,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

// Lucide's x, chevron-down, chevron-up, loader-circle, check and triangle-alert (ISC).
const CrossIcon = () => (
  <svg {...ICON}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);
const DownIcon = () => (
  <svg {...ICON}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);
const UpIcon = () => (
  <svg {...ICON}>
    <path d="m18 15-6-6-6 6" />
  </svg>
);
const BusyIcon = () => (
  <svg {...ICON} className="task-tray-spin">
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </svg>
);
const ReadyIcon = () => (
  <svg {...ICON}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const FailedIcon = () => (
  <svg {...ICON}>
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </svg>
);

const APP_NAMES: Record<TaskApp, string> = {
  polemic: "Polemic",
  cursive: "Cursive",
  binder: "Binder",
  waypoint: "Waypoint",
  primer: "Primer",
  rapport: "Rapport",
};

/** The page of Scholarkit that opens a result; null for work on a project that is only on one computer. */
export function taskPage({ id, app, place }: TaskInfo): string | null {
  const query = `?task=${encodeURIComponent(id)}`;
  if (place.device) return null;
  if (app === "rapport")
    return `/rapport/recordings/${encodeURIComponent(place.path ?? "")}`;
  if (app === "primer") return `/primer/${query}`;
  return place.project
    ? `/${app}/projects/${encodeURIComponent(place.project)}${query}`
    : null;
}

/** The task this page was opened for (`?task=<id>`), taken out of the address once read. */
function askedTask(): string | null {
  if (typeof location === "undefined") return null;
  const url = new URL(location.href);
  const id = url.searchParams.get("task");
  if (!id) return null;
  url.searchParams.delete("task");
  history.replaceState(history.state, "", url);
  return id;
}

/**
 * The work in the background, at the bottom right of every app: a small button says how much
 * runs, and opens the list, with the tasks of all apps. A card comes up only when something is
 * ready or failed; Later puts it away in the list. A result never changes anything by itself.
 */
export function TaskTray({
  app,
  onOpen,
  openPage,
  own = false,
  ready = true,
  translator = ACTIVE,
}: TaskTrayProps) {
  const listed = useTaskList();
  // What ended and is on the page right now is no news here.
  const tasks = listed.filter(
    (task) => (!own || task.app === app) && (isRunning(task) || !isHeld(task.id)),
  );
  const { t } = translator;
  const [open, setOpen] = useState(false);
  /** Why a result couldn't be shown, by task. */
  const [problems, setProblems] = useState<Record<string, string>>({});
  const list = useId();
  const button = useRef<HTMLButtonElement>(null);

  const show = async (task: TaskInfo, here = false) => {
    setOpen(false);
    void putOff([task.id]);
    try {
      if (task.app === app && onOpen && (await onOpen(task))) return;
    } catch (error) {
      setProblems((now) => ({
        ...now,
        [task.id]: error instanceof Error ? error.message : String(error),
      }));
      setOpen(true);
      return;
    }
    const page = here ? null : taskPage(task);
    if (!page) {
      setProblems((now) => ({
        ...now,
        [task.id]: t("Open the project where you started it, and try again."),
      }));
      setOpen(true);
    } else if (openPage) openPage(page);
    else window.open(pageAddress(page), "_blank", "noopener");
  };

  // A page opened for one task shows its result as soon as both are here.
  const [asked, setAsked] = useState<string | null>(null);
  useEffect(() => setAsked(askedTask()), []);
  const wanted = ready ? listed.find(({ id }) => id === asked) : undefined;
  const opener = useRef(show);
  useEffect(() => {
    opener.current = show;
  });
  useEffect(() => {
    if (!wanted) return;
    setAsked(null);
    if (!isRunning(wanted) && wanted.app === app) void opener.current(wanted, true);
  }, [wanted, app]);

  // The bell's list opens pages the way this app does.
  useEffect(() => setPageOpener(openPage), [openPage]);
  // A notification that came in while the app is open: one card, the newest.
  const { fresh } = useNotifications();
  const arrived = own ? fresh.filter((one) => one.app === app) : fresh;
  const notice = arrived[0];
  const noticeCard = notice && (
    <NoticeCard
      key={notice.id}
      notification={notice}
      more={arrived.length - 1}
      translator={translator}
      onClose={() => seenNotifications(arrived.map(({ id }) => id))}
    />
  );

  if (!tasks.length)
    return notice ? (
      <div className="task-tray">
        <div role="status" className="task-tray-news">
          {noticeCard}
        </div>
      </div>
    ) : null;

  const running = tasks.filter(isRunning);
  const failed = tasks.filter(({ state }) => state === "failed");
  const done = tasks.length - running.length - failed.length;
  const counts = [
    running.length && t("{count} running", { count: running.length }),
    done && t("{count} ready", { count: done }),
    failed.length && t("{count} failed", { count: failed.length }),
  ].filter((one) => typeof one === "string");
  /** What ended since the person last looked. */
  const news = open ? [] : tasks.filter((task) => !isRunning(task) && !task.later);
  const card = news[0];

  const row = (task: TaskInfo, inCard: boolean) => {
    const text = taskText(task, translator);
    const problem = problems[task.id];
    const busy = isRunning(task);
    const elsewhere =
      !busy &&
      task.state !== "failed" &&
      task.place.device !== undefined &&
      task.app !== app;
    const detail =
      problem ??
      (elsewhere
        ? t("Open it in {app}, on the computer where you started it.", {
            app: APP_NAMES[task.app],
          })
        : text.detail);
    const canRetry = task.state === "failed" && task.kind !== "transcription";
    const act =
      task.state === "failed"
        ? canRetry && {
            label: t("Try again"),
            run: () =>
              void tryTaskAgain(task.id).catch((error: unknown) =>
                setProblems((now) => ({
                  ...now,
                  [task.id]: error instanceof Error ? error.message : String(error),
                })),
              ),
          }
        : !busy && !elsewhere && { label: text.action, run: () => void show(task) };
    const cross = inCard
      ? { label: t("Close"), run: () => void putOff(news.map(({ id }) => id)) }
      : busy
        ? // Rapport's transcriptions run to their end.
          task.kind !== "transcription" && {
            label: t("Stop"),
            run: () => void stopTask(task.id).catch(() => {}),
          }
        : { label: t("Delete"), run: () => void dismissTask(task.id) };
    const buttons = act && (
      <button
        type="button"
        className="task-tray-button"
        data-main={task.state !== "failed" || undefined}
        onClick={() => {
          setProblems(({ [task.id]: _gone, ...rest }) => rest);
          act.run();
        }}
      >
        {act.label}
      </button>
    );
    return (
      <>
        <AppIcon app={task.app} />
        <div className="task-tray-body">
          <p className="task-tray-title">{text.title}</p>
          {detail && (
            <p
              className="task-tray-detail"
              data-problem={problem || task.state === "failed" ? "" : undefined}
            >
              {detail}
            </p>
          )}
          {busy && (
            <span
              className="task-tray-bar"
              role="progressbar"
              aria-label={text.title}
              aria-valuemin={0}
              aria-valuemax={task.total}
              {...(task.total > 1 && { "aria-valuenow": task.done })}
              data-open={task.total > 1 ? undefined : ""}
            >
              <span
                style={
                  task.total > 1
                    ? { width: `${(task.done / task.total) * 100}%` }
                    : undefined
                }
              />
            </span>
          )}
          {inCard && (
            <div className="task-tray-buttons">
              {buttons}
              <button
                type="button"
                className="task-tray-button"
                data-quiet=""
                onClick={() => void putOff(news.map(({ id }) => id))}
              >
                {t("Later")}
              </button>
            </div>
          )}
        </div>
        {!inCard && buttons}
        {cross && (
          <button
            type="button"
            className="task-tray-cross"
            aria-label={cross.label}
            title={cross.label}
            onClick={cross.run}
          >
            <CrossIcon />
          </button>
        )}
      </>
    );
  };

  const toggle = (next: boolean) => {
    setOpen(next);
    if (next) void putOff(news.map(({ id }) => id));
    else button.current?.focus();
  };

  return (
    <div
      className="task-tray"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        toggle(false);
      }}
    >
      <div role="status" className="task-tray-news">
        {!open && noticeCard}
        {card && <div className="task-tray-card">{row(card, true)}</div>}
      </div>
      {open && (
        <section
          id={list}
          className="task-tray-list"
          aria-label={t("In the background")}
        >
          <header>
            <p>{counts.join(", ")}</p>
            <button
              type="button"
              className="task-tray-cross"
              // The button that opened it is gone: Escape and Tab go on from here.
              autoFocus
              aria-label={t("Close")}
              title={t("Close")}
              onClick={() => toggle(false)}
            >
              <DownIcon />
            </button>
          </header>
          <ul>
            {tasks.map((task) => (
              <li key={task.id}>{row(task, false)}</li>
            ))}
          </ul>
          {running.length > 0 && (
            <footer>
              {running.some((task) => task.local)
                ? t("You can go on. Keep the app open: your own model does this.")
                : t("You can go on, or close the app. It carries on.")}
            </footer>
          )}
        </section>
      )}
      <button
        ref={button}
        type="button"
        className="task-tray-pill"
        aria-expanded={open}
        aria-controls={open ? list : undefined}
        hidden={open}
        onClick={() => toggle(true)}
      >
        <span
          className="task-tray-state"
          data-failed={!running.length && !done ? "" : undefined}
        >
          {running.length ? <BusyIcon /> : done ? <ReadyIcon /> : <FailedIcon />}
        </span>
        {counts[0]}
        <UpIcon />
      </button>
    </div>
  );
}

/**
 * The card for a notification that just came in, above the tray's own: what happened, with Open
 * (or Accept and Decline for an invite) and Later. It only points at the bell's list, where the
 * notification stays.
 */
function NoticeCard({
  notification,
  more,
  translator,
  onClose,
}: {
  notification: NotificationInfo;
  /** How many more came in with it. */
  more: number;
  translator: MenuTranslator;
  onClose: () => void;
}) {
  const { t, tn } = translator;
  const { title, detail, quote, invite, page } = notification;
  const state = inviteState(invite, translator);
  const others =
    more > 0
      ? tn(more, "And 1 more under the bell", "And {count} more under the bell")
      : null;
  return (
    <div className="task-tray-card" data-notice="">
      <NotificationIcon app={notification.app} />
      <div className="task-tray-body">
        <p className="task-tray-title">{title}</p>
        {quote && <p className="task-tray-detail">{`“${quote}”`}</p>}
        {(detail ?? state ?? others) && (
          <p className="task-tray-detail">
            {[detail, state, others].filter(Boolean).join(" · ")}
          </p>
        )}
        {invite === "open" ? (
          <InviteButtons notification={notification} translator={translator} />
        ) : (
          <div className="task-tray-buttons">
            {page && (
              <button
                type="button"
                className="task-tray-button"
                data-main=""
                onClick={() => {
                  onClose();
                  void readNotifications([notification.id]);
                  openNotificationPage(page);
                }}
              >
                {t("Open")}
              </button>
            )}
            <button
              type="button"
              className="task-tray-button"
              data-quiet=""
              onClick={onClose}
            >
              {t("Later")}
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        className="task-tray-cross"
        aria-label={t("Close")}
        title={t("Close")}
        onClick={onClose}
      >
        <CrossIcon />
      </button>
    </div>
  );
}
