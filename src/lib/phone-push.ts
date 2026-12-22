import { currentLanguage } from "@scholarkit/i18n";
import {
  notificationPermission,
  pushToken,
  stopPush,
  type NotificationPermission,
} from "@scholarkit/mobile";
import type { RapportServer } from "./server";

/**
 * "A transcript is ready to check" on this phone: the server pushes it once a transcription is
 * done (apps/api/src/push.ts), to the phones that handed it their token. Turned off in Settings,
 * the token is forgotten there.
 */

/** Whether this phone wants the push: kept on the phone, on until turned off. */
const READY_KEY = "rapport.push.ready";
/** The token last handed to the server, to forget it there. */
const TOKEN_KEY = "rapport.push.token";
/** The question before the phone's own was answered: it comes once. */
const ASKED_KEY = "rapport.push.asked";

const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode: it asks again next time.
  }
};

export const readyOn = () => stored(READY_KEY) !== "off";

const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

/** Hands the server this phone's token, when the push is on and the phone lets Rapport notify. */
export async function registerPhone(server: RapportServer): Promise<void> {
  if (!readyOn()) return;
  if ((await notificationPermission().catch(() => "denied")) !== "granted") return;
  const phone = await pushToken().catch(() => null);
  if (!phone) return;
  await server.registerPush({
    app: "rapport",
    platform: phone.platform,
    token: phone.token,
    sandbox: phone.sandbox,
    project: null,
    week: false,
    timeZone: timeZone(),
    language: currentLanguage(),
  });
  store(TOKEN_KEY, phone.token);
}

/** No more pushes on this phone: after signing out, or when the push is turned off. */
export async function forgetPhone(server: RapportServer): Promise<void> {
  const token = stored(TOKEN_KEY);
  store(TOKEN_KEY, null);
  if (token) await server.forgetPush(token).catch(() => {});
  await stopPush();
}

/** Whether to show the question before the phone's own: once, while the phone hasn't asked. */
export async function shouldAsk(): Promise<boolean> {
  if (stored(ASKED_KEY) || !readyOn()) return false;
  return (await notificationPermission().catch(() => "denied")) === "prompt";
}

/** The question was answered; with `allow`, the phone asks next. */
export async function answerAsk(allow: boolean): Promise<NotificationPermission> {
  store(ASKED_KEY, "1");
  return allow ? notificationPermission(true) : "prompt";
}

/** Settings' switch: turned on, the phone may ask; turned off, the server forgets the phone. */
export async function setReady(server: RapportServer, on: boolean): Promise<void> {
  store(READY_KEY, on ? "on" : "off");
  if (!on) return forgetPhone(server);
  await notificationPermission(true).catch(() => {});
  await registerPhone(server).catch(() => {});
}
