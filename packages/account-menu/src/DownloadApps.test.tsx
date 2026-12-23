// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DownloadApps, type DownloadAppsProps } from "./DownloadApps";
import { STORES, type AppStores, type PhoneApp } from "./downloads";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)";
const CHROMEBOOK = "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36";

const stores = (live: boolean) =>
  Object.fromEntries(
    Object.entries(STORES).map(([app, { ios, android }]) => [
      app,
      { ios: { ...ios, live }, android: { ...android, live } },
    ]),
  ) as Record<PhoneApp, AppStores>;

let root: Root | null = null;
let host: HTMLElement;

afterEach(() => {
  act(() => root?.unmount());
  host.remove();
  root = null;
  vi.restoreAllMocks();
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
});

async function render(
  props: Partial<DownloadAppsProps> = {},
  { agent = MAC, live = false } = {},
) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <DownloadApps app="binder" stores={stores(live)} {...props}>
        {(open, label) => (
          <button id="row" onClick={open}>
            {label}
          </button>
        )}
      </DownloadApps>,
    ),
  );
}

const row = () => host.querySelector<HTMLButtonElement>("#row");
const dialog = () => host.querySelector("dialog");
const press = (element: Element | null) =>
  act(async () => (element as HTMLElement).click());
const link = (label: string) =>
  [...host.querySelectorAll<HTMLAnchorElement>("a")].find((a) =>
    a.textContent?.includes(label),
  );

describe("DownloadApps", () => {
  it("opens the dialog with this computer's installer and the phone app coming soon", async () => {
    await render();
    expect(row()!.textContent).toBe("Download the apps");
    expect(dialog()).toBeNull();
    await press(row());
    expect(dialog()!.open).toBe(true);
    expect(dialog()!.textContent).toContain("Download Binder");
    expect(link("Download for macOS")!.getAttribute("href")).toBe(
      "/api/downloads/binder/macos-arm64",
    );
    expect(dialog()!.textContent).toContain("Coming soon");
    expect(host.querySelector(".download-dialog-qr")).toBeNull();
    await press(host.querySelector(".download-dialog-close"));
    expect(dialog()).toBeNull();
  });

  it("lists every installer in the menu, and Escape closes the menu before the dialog", async () => {
    await render();
    await press(row());
    const more = host.querySelector<HTMLButtonElement>(".download-split-more")!;
    await press(more);
    const items = [...host.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]')];
    expect(items.map((item) => item.getAttribute("href")!.split("/").pop())).toEqual([
      "macos-arm64",
      "macos-x64",
      "windows-exe",
      "windows-msi",
      "linux-appimage",
      "linux-deb",
      "linux-rpm",
    ]);
    expect(document.activeElement).toBe(items[0]);
    const key = (name: string) =>
      act(async () =>
        document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
        ),
      );
    await key("ArrowUp");
    expect(document.activeElement).toBe(items[6]);
    await key("Escape");
    expect(host.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(more);
    expect(dialog()).not.toBeNull();
  });

  it("shows the code and both stores once the app is out", async () => {
    await render({}, { live: true });
    await press(row());
    expect(host.querySelector(".download-dialog-qr")).not.toBeNull();
    expect(link("App Store")!.href).toBe("https://apps.apple.com/app/id6850638066");
    expect(link("Google Play")!.href).toContain("com.dwarsbit.binder");
    expect(dialog()!.textContent).not.toContain("Coming soon");
  });

  it("offers Polemic for the computer only", async () => {
    await render({ app: "polemic" }, { live: true });
    expect(row()!.textContent).toBe("Download the desktop app");
    await press(row());
    expect(dialog()!.textContent).not.toContain("On your phone");
  });

  it("offers Rapport for the phone only, once it is out", async () => {
    await render({ app: "rapport" });
    expect(row()).toBeNull();
    act(() => root!.unmount());
    await render({ app: "rapport" }, { live: true });
    expect(row()!.textContent).toBe("Download the phone app");
    await press(row());
    expect(dialog()!.textContent).toContain("Record on your phone");
    expect(dialog()!.textContent).not.toContain("On your computer");
  });

  it("opens the phone's own store in a phone's browser", async () => {
    await render({}, { agent: IPHONE });
    expect(row()).toBeNull();
    act(() => root!.unmount());
    await render({}, { agent: IPHONE, live: true });
    await press(row());
    expect(link("Open in the App Store")!.href).toContain("apps.apple.com");
    expect(host.querySelector(".download-split")).toBeNull();
  });

  it("asks for the system where it doesn't know one", async () => {
    await render({}, { agent: CHROMEBOOK });
    await press(row());
    expect(dialog()!.textContent).toContain("Choose your system");
    expect(link("Download for")).toBeUndefined();
  });

  it("shows nothing in the desktop and phone apps", async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    await render({}, { live: true });
    expect(row()).toBeNull();
  });
});
