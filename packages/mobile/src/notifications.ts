import { addPluginListener, invoke } from "@tauri-apps/api/core";

/** A notification the phone shows at a set time, also while the app is closed. */
export interface Notice {
  title: string;
  body: string;
  /** When, in milliseconds since 1970. */
  at: number;
  /** Its kind, which gives it buttons: see `setNoticeButtons`. */
  kind?: string;
  /** What it reminds of, handed back when one of its buttons is pressed. */
  key?: string;
}

/**
 * Local reminders: what the app hands the phone to show later, with no server involved. Each
 * call replaces everything handed before, so the app passes the whole coming list each time.
 * The app's Rust side has the `notify_cancel_all` and `notify_at` commands (Waypoint's
 * `src-tauri/src/notify.rs`). iOS keeps at most 64, so pass the soonest first and fewer than that.
 */
export async function replaceNotices(notices: Notice[]): Promise<void> {
  await invoke("notify_cancel_all");
  for (const [index, one] of notices.entries())
    await invoke("notify_at", {
      id: index + 1,
      title: one.title,
      body: one.body,
      at: one.at,
      kind: one.kind ?? null,
      key: one.key ?? null,
    });
}

/** A kind of notice and its buttons. "later" shows it again in an hour, on its own. */
export interface NoticeKind {
  id: string;
  buttons: Array<{
    id: string;
    title: string;
    /** Opens the app to do it: needed for anything but "later". */
    open?: boolean;
  }>;
}

/** Sets the buttons of each kind of notice, in the app's language. */
export const setNoticeButtons = (kinds: NoticeKind[]) =>
  invoke("notify_actions", { kinds });

/** A button pressed on a notice: the button and the notice's key. */
export interface NoticePress {
  action: string;
  key: string;
}

/** Ids of notices shown again an hour later start here, clear of those the app sets (1 to 64). */
const AGAIN_ID = 1_000;
const LATER_MS = 60 * 60 * 1000;

/** What tauri-plugin-notifications hands over when a button on a notice is pressed. */
interface ActionPerformed {
  actionId: string;
  notification?: {
    id?: number;
    title?: string;
    body?: string;
    actionTypeId?: string;
    extra?: Record<string, unknown>;
  };
}

/**
 * Calls `handler` for each button pressed on a notice while the app runs. "Remind me in 1 hour"
 * (`later`) sets the notice again by itself; a tap on the notice or dismissing it is no button.
 * Returns the function that stops it.
 */
export function onNoticePress(handler: (press: NoticePress) => void): () => void {
  let stopped = false;
  const listening = addPluginListener<ActionPerformed>(
    "notifications",
    "actionPerformed",
    (performed) => {
      if (stopped) return;
      const notice = performed.notification ?? {};
      const key = typeof notice.extra?.key === "string" ? notice.extra.key : "";
      if (performed.actionId === "tap" || performed.actionId === "dismiss") return;
      if (performed.actionId === "later") {
        void invoke("notify_at", {
          id: AGAIN_ID + ((notice.id ?? 0) % AGAIN_ID),
          title: notice.title ?? "",
          body: notice.body ?? "",
          at: Date.now() + LATER_MS,
          kind: notice.actionTypeId ?? null,
          key: key || null,
        }).catch(() => {});
        return;
      }
      handler({ action: performed.actionId, key });
    },
  );
  return () => {
    stopped = true;
    void listening.then((listener) => listener.unregister()).catch(() => {});
  };
}
