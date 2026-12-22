import { addPluginListener, invoke } from "@tauri-apps/api/core";
import { pushData, type PushData } from "@scholarkit/contracts";

// Pushes from the server: the phone's token for APNs or Firebase, and the pushes that come in
// while the app runs. The app's Rust side has the `notify_permission`, `push_token` and
// `push_stop` commands (Waypoint's `src-tauri/src/notify.rs`), on tauri-plugin-notifications.

/** Whether the phone lets the app show notifications; "prompt": it hasn't asked yet. */
export type NotificationPermission = "granted" | "denied" | "prompt";

/** The phone's answer; with `ask`, the phone asks first when it hasn't yet. */
export const notificationPermission = (ask = false) =>
  invoke<NotificationPermission>("notify_permission", { ask });

export interface PushToken {
  platform: "ios" | "android";
  token: string;
  /** A build from Xcode: APNs' sandbox serves it. */
  sandbox: boolean;
}

/** The phone's push token. Fails without permission, or without Firebase on Android. */
export const pushToken = () => invoke<PushToken>("push_token");

/** Stops pushes on this phone, after signing out. */
export const stopPush = () => invoke("push_stop").catch(() => {});

/**
 * Calls `handler` with the data of each push that comes in while the app runs: a quiet
 * `refresh`, or the Monday push. Returns the function that stops it.
 */
export function onPush(handler: (data: PushData) => void): () => void {
  let stopped = false;
  const listening = addPluginListener<Record<string, unknown>>(
    "notifications",
    "push-message",
    (payload) => {
      if (stopped) return;
      // Firebase hands the data on its own; APNs next to `aps`.
      const parsed = pushData.safeParse(payload.data ?? payload);
      if (parsed.success) handler(parsed.data);
    },
  );
  return () => {
    stopped = true;
    void listening.then((listener) => listener.unregister()).catch(() => {});
  };
}
