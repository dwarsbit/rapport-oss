import { describe, expect, it } from "vitest";
import {
  detectDevice,
  downloadOffer,
  getAppUrl,
  installerUrl,
  liveStores,
  STORES,
  suggestedInstaller,
  type AppStores,
  type PhoneApp,
} from "./downloads";

const AGENTS = {
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
  chromebook: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36",
};

/** The stores with every app in them, or only in Apple's. */
const launched = (android = true) =>
  Object.fromEntries(
    Object.entries(STORES).map(([app, { ios, android: play }]) => [
      app,
      { ios: { ...ios, live: true }, android: { ...play, live: android } },
    ]),
  ) as Record<PhoneApp, AppStores>;
const nowhere = Object.fromEntries(
  Object.entries(STORES).map(([app, { ios, android }]) => [
    app,
    { ios: { ...ios, live: false }, android: { ...android, live: false } },
  ]),
) as Record<PhoneApp, AppStores>;

describe("detectDevice", () => {
  it("tells computers and phones apart", () => {
    expect(detectDevice({ userAgent: AGENTS.mac, maxTouchPoints: 0 })).toBe("macos");
    expect(detectDevice({ userAgent: AGENTS.windows })).toBe("windows");
    expect(detectDevice({ userAgent: AGENTS.linux })).toBe("linux");
    expect(detectDevice({ userAgent: AGENTS.iphone })).toBe("ios");
    expect(detectDevice({ userAgent: AGENTS.android })).toBe("android");
    expect(detectDevice({ userAgent: AGENTS.chromebook })).toBe("other");
  });

  it("knows an iPad, which says it is a Mac", () => {
    expect(detectDevice({ userAgent: AGENTS.mac, maxTouchPoints: 5 })).toBe("ios");
  });
});

describe("suggestedInstaller", () => {
  const mac = (architecture: string) => ({
    userAgent: AGENTS.mac,
    userAgentData: { getHighEntropyValues: async () => ({ architecture }) },
  });

  it("offers Apple silicon unless the browser says the Mac is an Intel one", async () => {
    expect(await suggestedInstaller({ userAgent: AGENTS.mac })).toBe("macos-arm64");
    expect(await suggestedInstaller(mac("arm"))).toBe("macos-arm64");
    expect(await suggestedInstaller(mac("x86"))).toBe("macos-x64");
  });

  it("falls back to Apple silicon when the browser won't say", async () => {
    const shy = {
      userAgent: AGENTS.mac,
      userAgentData: { getHighEntropyValues: () => Promise.reject(new Error("no")) },
    };
    expect(await suggestedInstaller(shy)).toBe("macos-arm64");
  });

  it("has one for Windows and Linux, and none elsewhere", async () => {
    expect(await suggestedInstaller({ userAgent: AGENTS.windows })).toBe("windows-exe");
    expect(await suggestedInstaller({ userAgent: AGENTS.linux })).toBe(
      "linux-appimage",
    );
    expect(await suggestedInstaller({ userAgent: AGENTS.chromebook })).toBeNull();
  });
});

describe("downloadOffer", () => {
  it("says coming soon while the phone app is in no store", () => {
    expect(downloadOffer("binder", "macos", nowhere)).toEqual({
      desktop: true,
      phone: "soon",
    });
    expect(downloadOffer("polemic", "macos", nowhere)).toEqual({
      desktop: true,
      phone: null,
    });
    // Rapport has no desktop app, and a phone has nothing to open yet.
    expect(downloadOffer("rapport", "macos", nowhere)).toBeNull();
    expect(downloadOffer("binder", "ios", nowhere)).toBeNull();
  });

  it("shows the code once it is, and on a phone its own store", () => {
    expect(downloadOffer("binder", "windows", launched())).toEqual({
      desktop: true,
      phone: "scan",
    });
    expect(downloadOffer("rapport", "macos", launched())).toEqual({
      desktop: false,
      phone: "scan",
    });
    expect(downloadOffer("binder", "ios", launched(false))).toEqual({
      desktop: false,
      phone: "store",
    });
    expect(downloadOffer("binder", "android", launched(false))).toBeNull();
    expect(downloadOffer("polemic", "ios", launched())).toBeNull();
  });
});

describe("addresses", () => {
  it("names the store pages that are live", () => {
    expect(liveStores("binder", nowhere)).toBeNull();
    expect(liveStores("binder", launched(false))).toEqual({
      ios: "https://apps.apple.com/app/id6850638066",
    });
    expect(liveStores("waypoint", launched())?.android).toBe(
      "https://play.google.com/store/apps/details?id=com.dwarsbit.waypoint",
    );
    expect(getAppUrl("cursive")).toBe("https://scholarkit.app/get/cursive/");
  });

  it("asks the API for an installer", () => {
    expect(
      installerUrl("binder", "macos-arm64", "https://binder.scholarkit.app/projects/1"),
    ).toBe("https://api.scholarkit.app/api/downloads/binder/macos-arm64");
  });
});
