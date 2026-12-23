/**
 * What there is to download of each app: the desktop installers, and the phone app in its two
 * stores. The one list behind the apps' download dialog, the QR code in it and the website's
 * /get/<app> page, which the code opens. No imports but the addresses, so the website reads it too.
 */
import { webAddress } from "./addresses";

/** The apps with something to download. Primer is for the browser only. */
export type DownloadApp = "binder" | "polemic" | "cursive" | "waypoint" | "rapport";
export type DesktopApp = Exclude<DownloadApp, "rapport">;
export type PhoneApp = Exclude<DownloadApp, "polemic">;

export const DOWNLOAD_NAMES: Record<DownloadApp, string> = {
  binder: "Binder",
  polemic: "Polemic",
  cursive: "Cursive",
  waypoint: "Waypoint",
  rapport: "Rapport",
};

export const PHONE_APPS: readonly PhoneApp[] = [
  "binder",
  "cursive",
  "waypoint",
  "rapport",
];

export const isPhoneApp = (app: DownloadApp): app is PhoneApp =>
  (PHONE_APPS as readonly string[]).includes(app);
export const hasDesktopApp = (app: DownloadApp): app is DesktopApp => app !== "rapport";

export interface Store {
  url: string;
  /**
   * Whether the app is in the store. While false, the app says "Coming soon" for that phone.
   * Turn it on once the store shows the app, then Promote and run the Website workflow.
   */
  live: boolean;
}

export type PhonePlatform = "ios" | "android";
export type AppStores = Record<PhonePlatform, Store>;

const stores = (
  appStoreId: string,
  androidPackage: string,
  live: { ios: boolean; android: boolean },
): AppStores => ({
  ios: { url: `https://apps.apple.com/app/id${appStoreId}`, live: live.ios },
  android: {
    url: `https://play.google.com/store/apps/details?id=${androidPackage}`,
    live: live.android,
  },
});

/** The phone apps' store pages. */
export const STORES: Record<PhoneApp, AppStores> = {
  binder: stores("6850638066", "com.dwarsbit.binder", { ios: false, android: false }),
  cursive: stores("6850638412", "com.dwarsbit.cursive", { ios: false, android: false }),
  waypoint: stores("6850637822", "com.dwarsbit.waypoint", {
    ios: false,
    android: false,
  }),
  rapport: stores("6850638546", "com.dwarsbit.rapport", { ios: false, android: false }),
};

/** The store pages of an app that is in at least one store; null for the others. */
export function liveStores(
  app: DownloadApp,
  all: Record<PhoneApp, AppStores> = STORES,
): Partial<Record<PhonePlatform, string>> | null {
  if (!isPhoneApp(app)) return null;
  const { ios, android } = all[app];
  if (!ios.live && !android.live) return null;
  return {
    ...(ios.live ? { ios: ios.url } : {}),
    ...(android.live ? { android: android.url } : {}),
  };
}

/** The address in the QR code: a page of ours that opens the right store for the phone. */
export const getAppUrl = (app: PhoneApp): string =>
  `https://scholarkit.app/get/${app}/`;

export type DesktopSystem = "macos" | "windows" | "linux";

export const SYSTEM_NAMES: Record<DesktopSystem, string> = {
  macos: "macOS",
  windows: "Windows",
  linux: "Linux",
};

/** The desktop installers of a release, in the order the dialog lists them. */
export const INSTALLERS = [
  { id: "macos-arm64", system: "macos", extension: ".dmg" },
  { id: "macos-x64", system: "macos", extension: ".dmg" },
  { id: "windows-exe", system: "windows", extension: ".exe" },
  { id: "windows-msi", system: "windows", extension: ".msi" },
  { id: "linux-appimage", system: "linux", extension: ".AppImage" },
  { id: "linux-deb", system: "linux", extension: ".deb" },
  { id: "linux-rpm", system: "linux", extension: ".rpm" },
] as const satisfies readonly {
  id: string;
  system: DesktopSystem;
  extension: string;
}[];

export type InstallerId = (typeof INSTALLERS)[number]["id"];

/** The installer of the latest release: the API sends the browser on to the file. */
export const installerUrl = (
  app: DesktopApp,
  installer: InstallerId,
  from?: string | URL,
): string => webAddress("api", `/api/downloads/${app}/${installer}`, from);

/** What the page runs on: a phone, a computer, or something we have no app for. */
export type Device = PhonePlatform | DesktopSystem | "other";

interface NavigatorLike {
  userAgent: string;
  maxTouchPoints?: number;
  userAgentData?: {
    getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }>;
  };
}

export function detectDevice(nav: NavigatorLike): Device {
  const agent = nav.userAgent;
  if (/iPhone|iPad|iPod/.test(agent)) return "ios";
  if (/Android/.test(agent)) return "android";
  // An iPad says it is a Mac, but no Mac has a touch screen.
  if (/Mac/.test(agent)) return (nav.maxTouchPoints ?? 0) > 1 ? "ios" : "macos";
  if (/Windows/.test(agent)) return "windows";
  if (/Linux/.test(agent)) return "linux";
  return "other";
}

/**
 * The installer to offer first. A Mac counts as Apple silicon unless the browser says it is an
 * Intel one: Chrome and Edge do, Safari and Firefox don't.
 */
export async function suggestedInstaller(
  nav: NavigatorLike,
): Promise<InstallerId | null> {
  switch (detectDevice(nav)) {
    case "macos": {
      const more = await nav.userAgentData
        ?.getHighEntropyValues?.(["architecture"])
        .catch(() => null);
      return more?.architecture === "x86" ? "macos-x64" : "macos-arm64";
    }
    case "windows":
      return "windows-exe";
    case "linux":
      return "linux-appimage";
    default:
      return null;
  }
}

/** The parts of an app's download dialog on a device; null when there is nothing to offer. */
export interface DownloadOffer {
  desktop: boolean;
  /** "soon": not in a store yet. "scan": a QR code for the phone. "store": this phone's store. */
  phone: "soon" | "scan" | "store" | null;
}

export function downloadOffer(
  app: DownloadApp,
  device: Device,
  all: Record<PhoneApp, AppStores> = STORES,
): DownloadOffer | null {
  const live = liveStores(app, all);
  // On a phone: only its own store. It can't run the desktop app, or scan its own screen.
  if (device === "ios" || device === "android")
    return live?.[device] ? { desktop: false, phone: "store" } : null;
  const desktop = hasDesktopApp(app);
  if (live) return { desktop, phone: "scan" };
  // Without a desktop app there is nothing to download yet.
  return desktop ? { desktop, phone: isPhoneApp(app) ? "soon" : null } : null;
}
