import { currentLanguage, formatNumber, t, tn } from "@scholarkit/i18n";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { pageAddress } from "./addresses";
import { AppIcon, ScholarkitIcon, type ListedApp } from "./AppSwitcher";
import type { MenuTranslator } from "./format";
import {
  answerNotification,
  loadEarlierNotifications,
  readNotifications,
  seenNotifications,
  useNotifications,
  type NotificationInfo,
} from "./notifications";

const ACTIVE: MenuTranslator = { t, tn, formatNumber };

const ICON = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

// Lucide's bell, check-check and settings (ISC).
const BellIcon = () => (
  <svg {...ICON}>
    <path d="M10.268 21a2 2 0 0 0 3.464 0" />
    <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
  </svg>
);
const ReadAllIcon = () => (
  <svg {...ICON}>
    <path d="M18 6 7 17l-5-5" />
    <path d="m22 10-7.5 7.5L13 16" />
  </svg>
);
const SettingsIcon = () => (
  <svg {...ICON}>
    <path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const APPS: readonly string[] = [
  "polemic",
  "cursive",
  "binder",
  "waypoint",
  "rapport",
  "primer",
  "automata",
  "figure",
  "logic",
  "formula",
  "chart",
  "molecule",
];

/** The icon of the app a notification is about; Scholarkit's for the account's own. */
export const NotificationIcon = ({ app }: { app: string | null }) =>
  app && APPS.includes(app) ? <AppIcon app={app as ListedApp} /> : <ScholarkitIcon />;

/** How this app opens a page of Scholarkit; the tray of every app says how (TaskTray). */
let opener: ((path: string) => void) | undefined;
export function setPageOpener(open: ((path: string) => void) | undefined): () => void {
  opener = open;
  return () => {
    if (opener === open) opener = undefined;
  };
}

/** Opens a page of Scholarkit: in this tab when it is this app's own, else in a new one. */
export function openNotificationPage(page: string) {
  if (opener) return opener(page);
  const address = pageAddress(page);
  const here = new URL(address, location.href).origin === location.origin;
  if (here) location.assign(address);
  else window.open(address, "_blank", "noopener");
}

/** When it happened, short: "now", "10 min", "9:00", "Mon", "Nov 18". */
export function whenText(
  at: string,
  now: number,
  { t }: Pick<MenuTranslator, "t">,
  language = currentLanguage(),
): string {
  const then = new Date(at);
  const minutes = Math.floor((now - then.getTime()) / 60_000);
  if (minutes < 1) return t("Now");
  if (minutes < 60) return t("{count} min", { count: minutes });
  const day = (date: Date) =>
    `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, options).format(then);
  if (day(then) === day(new Date(now)))
    return format({ hour: "numeric", minute: "2-digit" });
  if (minutes < 7 * 24 * 60) return format({ weekday: "short" });
  return format({ month: "short", day: "numeric" });
}

/** The words of an invite that was answered or is gone. */
export function inviteState(
  invite: NotificationInfo["invite"],
  { t }: Pick<MenuTranslator, "t">,
): string | null {
  if (invite === "accepted") return t("You accepted");
  if (invite === "declined") return t("You declined");
  if (invite === "gone") return t("This invite has expired or was canceled");
  return null;
}

/** Accept and Decline of an invite, with why an answer didn't work. */
export function InviteButtons({
  notification,
  translator,
}: {
  notification: NotificationInfo;
  translator: MenuTranslator;
}) {
  const { t } = translator;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const answer = (accept: boolean) => {
    setBusy(true);
    setProblem(null);
    answerNotification(notification.id, accept)
      .catch((error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error)),
      )
      .finally(() => setBusy(false));
  };
  return (
    <>
      <div className="notifications-buttons">
        <button
          type="button"
          className="notifications-button"
          data-main=""
          disabled={busy}
          onClick={() => answer(true)}
        >
          {t("Accept")}
        </button>
        <button
          type="button"
          className="notifications-button"
          disabled={busy}
          onClick={() => answer(false)}
        >
          {t("Decline")}
        </button>
      </div>
      {problem && (
        <p className="notifications-detail" data-problem="" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

function Row({
  notification,
  now,
  translator,
  onOpen,
}: {
  notification: NotificationInfo;
  now: number;
  translator: MenuTranslator;
  onOpen: (notification: NotificationInfo) => void;
}) {
  const { t } = translator;
  const { title, detail, quote, invite, page, read } = notification;
  const state = inviteState(invite, translator);
  const body: ReactNode = (
    <>
      <span className="notifications-title">{title}</span>
      {quote && <span className="notifications-quote">{`“${quote}”`}</span>}
      {(state ?? detail) && (
        <span className="notifications-detail">
          {[detail, state].filter(Boolean).join(" · ")}
        </span>
      )}
    </>
  );
  return (
    <li className="notifications-row" data-unread={read ? undefined : ""}>
      <NotificationIcon app={notification.app} />
      <div className="notifications-body">
        {page ? (
          <button
            type="button"
            className="notifications-open"
            onClick={() => onOpen(notification)}
          >
            {body}
          </button>
        ) : (
          <div className="notifications-open">{body}</div>
        )}
        {invite === "open" && (
          <InviteButtons notification={notification} translator={translator} />
        )}
      </div>
      <span className="notifications-when">
        {whenText(notification.at, now, translator)}
      </span>
      {read ? (
        <span className="notifications-dot" data-read="" aria-hidden />
      ) : (
        <button
          type="button"
          className="notifications-dot"
          aria-label={t("Mark as read")}
          title={t("Mark as read")}
          onClick={() => void readNotifications([notification.id])}
        />
      )}
    </li>
  );
}

export interface NotificationBellProps {
  /** For pages that translate per request; the apps leave it out and get the active language. */
  translator?: MenuTranslator;
}

/**
 * The bell in the header of every app, beside the avatar: a dot says that something is unread,
 * and the list under it is the same in every app. An invite is answered in its row; every other
 * notification opens what it is about. Nothing shows until the server has answered, so an app
 * that isn't signed in, or a server from before notifications, has no bell.
 */
export function NotificationBell({ translator = ACTIVE }: NotificationBellProps) {
  const { notifications, unread, more, loaded } = useNotifications();
  const { t, tn } = translator;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useId();

  // Whatever shows in the open list was looked at: no card says it again.
  const count = notifications.length;
  useEffect(() => {
    if (open) seenNotifications();
  }, [open, count]);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (!loaded) return null;

  const label =
    unread > 0
      ? tn(unread, "Notifications, 1 unread", "Notifications, {count} unread")
      : t("Notifications");
  const show = (notification: NotificationInfo) => {
    setOpen(false);
    void readNotifications([notification.id]);
    if (notification.page) openNotificationPage(notification.page);
  };
  const earlier = () => {
    setLoading(true);
    loadEarlierNotifications()
      .catch(() => {
        // Offline: the button stays, to try again.
      })
      .finally(() => setLoading(false));
  };

  return (
    <div
      ref={root}
      className="notifications"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="notifications-bell"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? list : undefined}
        aria-label={label}
        title={label}
        onClick={() => {
          setNow(Date.now());
          setOpen(!open);
        }}
      >
        <BellIcon />
        {unread > 0 && <span className="notifications-unread" aria-hidden />}
      </button>
      {open && (
        <section
          id={list}
          role="dialog"
          aria-label={t("Notifications")}
          className="notifications-list"
        >
          <header>
            <p>{t("Notifications")}</p>
            <button
              type="button"
              className="notifications-tool"
              aria-label={t("Mark all as read")}
              title={t("Mark all as read")}
              disabled={unread === 0}
              onClick={() => void readNotifications()}
            >
              <ReadAllIcon />
            </button>
            <button
              type="button"
              className="notifications-tool"
              aria-label={t("Notification settings")}
              title={t("Notification settings")}
              onClick={() => {
                setOpen(false);
                openNotificationPage("/account#notifications");
              }}
            >
              <SettingsIcon />
            </button>
          </header>
          {notifications.length === 0 ? (
            <p className="notifications-none">
              {t("Nothing yet. Invites, comments and deadlines show up here.")}
            </p>
          ) : (
            <ul>
              {notifications.map((notification) => (
                <Row
                  key={notification.id}
                  notification={notification}
                  now={now}
                  translator={translator}
                  onOpen={show}
                />
              ))}
            </ul>
          )}
          {more && (
            <footer>
              <button type="button" disabled={loading} onClick={earlier}>
                {t("Show earlier")}
              </button>
            </footer>
          )}
        </section>
      )}
    </div>
  );
}
