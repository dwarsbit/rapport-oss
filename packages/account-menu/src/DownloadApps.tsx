import { msg, t as activeT, type Translator } from "@scholarkit/i18n";
import { Illustration } from "@scholarkit/illustrations";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  detectDevice,
  DOWNLOAD_NAMES,
  downloadOffer,
  getAppUrl,
  hasDesktopApp,
  INSTALLERS,
  installerUrl,
  isPhoneApp,
  liveStores,
  STORES,
  suggestedInstaller,
  SYSTEM_NAMES,
  type AppStores,
  type DesktopApp,
  type DesktopSystem,
  type Device,
  type DownloadApp,
  type DownloadOffer,
  type InstallerId,
  type PhoneApp,
} from "./downloads";
import { QrCode } from "./qr";

/** What each installer is called in the menu, under its system. */
const INSTALLER_LABELS: Record<InstallerId, string> = {
  "macos-arm64": msg("Apple silicon"),
  "macos-x64": msg("Intel"),
  "windows-exe": msg("Installer"),
  "windows-msi": "MSI",
  "linux-appimage": "AppImage",
  "linux-deb": "Debian, Ubuntu",
  "linux-rpm": "Fedora, openSUSE",
};

/** Under the button: what it downloads, and where the others are. */
const INSTALLER_NOTES: Partial<Record<InstallerId, string>> = {
  "macos-arm64": msg("For Apple silicon. Intel, Windows and Linux are in the menu."),
  "macos-x64": msg("For Intel. Apple silicon, Windows and Linux are in the menu."),
  "windows-exe": msg("For Windows 10 or later. macOS and Linux are in the menu."),
  "linux-appimage": msg(
    "As an AppImage. Other formats, macOS and Windows are in the menu.",
  ),
};

/** Under "On your phone", while the app isn't in a store or the reader is on the phone. */
const PHONE_LINES: Record<PhoneApp, string> = {
  binder: msg("For iPhone and Android, with the same binders as here."),
  cursive: msg("For iPhone and Android, with the same projects as here."),
  waypoint: msg("For iPhone and Android, with the same study plans as here."),
  rapport: msg("For iPhone and Android, with the same recordings as here."),
};

const SYSTEMS: DesktopSystem[] = ["macos", "windows", "linux"];
const STORE_NAMES = { ios: "App Store", android: "Google Play" } as const;

/** Whether this is one of our own desktop or phone apps, not a browser. */
const inApp = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface DownloadAppsProps {
  app: DownloadApp;
  /** The button that opens the dialog, drawn by the app: a row in its sidebar, or an icon. */
  children: (open: () => void, label: string) => ReactNode;
  translator?: Pick<Translator, "t">;
  /** For tests: the stores as they will be. */
  stores?: Record<PhoneApp, AppStores>;
}

/**
 * The button for the desktop and phone apps, above Settings, and the dialog it opens. Shows
 * nothing in the desktop and phone apps themselves, nor where there is nothing to download.
 */
export function DownloadApps({
  app,
  children,
  translator = { t: activeT },
  stores = STORES,
}: DownloadAppsProps) {
  const { t } = translator;
  const [open, setOpen] = useState(false);
  const [device] = useState<Device>(() => detectDevice(navigator));
  const offer = inApp() ? null : downloadOffer(app, device, stores);
  if (!offer) return null;
  const label = !offer.desktop
    ? t("Download the phone app")
    : offer.phone
      ? t("Download the apps")
      : t("Download the desktop app");
  return (
    <>
      {children(() => setOpen(true), label)}
      {open && (
        <DownloadDialog
          app={app}
          offer={offer}
          device={device}
          stores={stores}
          translator={translator}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

// Lucide's x, download, chevron-down and arrow-up-right (ISC).
const ICON = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
const CloseIcon = () => (
  <svg {...ICON} width={16} height={16}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);
const DownloadIcon = () => (
  <svg {...ICON} width={14} height={14}>
    <path d="M12 15V3" />
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m7 10 5 5 5-5" />
  </svg>
);
const ChevronIcon = () => (
  <svg {...ICON} width={14} height={14}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);
const ArrowIcon = () => (
  <svg {...ICON} width={13} height={13}>
    <path d="M7 7h10v10" />
    <path d="M7 17 17 7" />
  </svg>
);

function DownloadDialog({
  app,
  offer,
  device,
  stores,
  translator,
  onClose,
}: {
  app: DownloadApp;
  offer: DownloadOffer;
  device: Device;
  stores: Record<PhoneApp, AppStores>;
  translator: Pick<Translator, "t">;
  onClose: () => void;
}) {
  const { t } = translator;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    // The dialog itself takes the focus, so no button shows a ring before a key is pressed.
    dialog.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      className="download-dialog"
      data-columns={offer.desktop && offer.phone ? 2 : 1}
      tabIndex={-1}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        // Escape closes the menu first.
        if (menu) setMenu(false);
        else onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <button
        type="button"
        className="download-dialog-close"
        aria-label={t("Close")}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
      <h2 id={titleId} className="download-dialog-title">
        {t("Download {app}", { app: DOWNLOAD_NAMES[app] })}
      </h2>
      <div className="download-dialog-columns">
        {offer.desktop && hasDesktopApp(app) && (
          <Computer app={app} translator={translator} menu={menu} onMenu={setMenu} />
        )}
        {offer.phone && isPhoneApp(app) && (
          <Phone
            app={app}
            mode={offer.phone}
            device={device}
            stores={stores}
            translator={translator}
          />
        )}
      </div>
    </dialog>
  );
}

/** The desktop app: the installer for this computer on the button, the others in its menu. */
function Computer({
  app,
  translator: { t },
  menu,
  onMenu,
}: {
  app: DesktopApp;
  translator: Pick<Translator, "t">;
  menu: boolean;
  onMenu: (open: boolean) => void;
}) {
  const [suggested, setSuggested] = useState<InstallerId | null>(null);
  const split = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    let here = true;
    void suggestedInstaller(navigator).then((id) => {
      if (here) setSuggested(id);
    });
    return () => {
      here = false;
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    const away = (event: PointerEvent) => {
      if (!split.current?.contains(event.target as Node)) onMenu(false);
    };
    document.addEventListener("pointerdown", away);
    split.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [menu, onMenu]);

  const keys = (event: KeyboardEvent) => {
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = {
      ArrowDown: (at + 1) % items.length,
      ArrowUp: (at - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      items[to]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onMenu(false);
      trigger.current?.focus();
    } else if (event.key === "Tab") onMenu(false);
  };

  const main = INSTALLERS.find((installer) => installer.id === suggested);
  const note = main && INSTALLER_NOTES[main.id];

  return (
    <section className="download-dialog-column">
      <div className="download-dialog-picture">
        <Illustration name="laptop" width={190} />
      </div>
      <h3>{t("On your computer")}</h3>
      <p>{t("Work offline, with your files in folders of your own.")}</p>
      <div className="download-dialog-action">
        <div ref={split} className="download-split">
          {/* A new tab, which closes by itself: the app never thinks you are leaving it. */}
          {main && (
            <a
              className="download-split-main"
              href={installerUrl(app, main.id)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <DownloadIcon />
              {t("Download for {system}", { system: SYSTEM_NAMES[main.system] })}
            </a>
          )}
          <button
            ref={trigger}
            type="button"
            className="download-split-more"
            aria-label={main ? t("Other systems and formats") : undefined}
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-controls={menu ? menuId : undefined}
            onClick={() => onMenu(!menu)}
          >
            {!main && t("Choose your system")}
            <ChevronIcon />
          </button>
          {menu && (
            <div
              id={menuId}
              role="menu"
              className="download-menu"
              aria-label={t("Other systems and formats")}
              onKeyDown={keys}
            >
              {SYSTEMS.map((system) => (
                <div key={system} role="group" aria-label={SYSTEM_NAMES[system]}>
                  <small aria-hidden="true">{SYSTEM_NAMES[system]}</small>
                  {INSTALLERS.filter((installer) => installer.system === system).map(
                    (installer) => (
                      <a
                        key={installer.id}
                        role="menuitem"
                        tabIndex={-1}
                        href={installerUrl(app, installer.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onMenu(false)}
                      >
                        {t(INSTALLER_LABELS[installer.id])}
                        <span>{installer.extension}</span>
                      </a>
                    ),
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {note && <p className="download-dialog-note">{t(note)}</p>}
    </section>
  );
}

/** The phone app: "Coming soon", a QR code to scan, or the store of the phone it's open on. */
function Phone({
  app,
  mode,
  device,
  stores,
  translator: { t },
}: {
  app: PhoneApp;
  mode: NonNullable<DownloadOffer["phone"]>;
  device: Device;
  stores: Record<PhoneApp, AppStores>;
  translator: Pick<Translator, "t">;
}) {
  const live = liveStores(app, stores) ?? {};
  return (
    <section className="download-dialog-column">
      <div className="download-dialog-picture">
        {mode === "scan" ? (
          <QrCode
            className="download-dialog-qr"
            text={getAppUrl(app)}
            label={t("QR code for the phone app")}
          />
        ) : (
          <Illustration name="phone" width={190} />
        )}
      </div>
      <h3>{app === "rapport" ? t("Record on your phone") : t("On your phone")}</h3>
      <p>
        {mode === "scan"
          ? t("Scan the code with your phone's camera.")
          : t(PHONE_LINES[app])}
      </p>
      <div className="download-dialog-action">
        {mode === "soon" && (
          <span className="download-dialog-soon">{t("Coming soon")}</span>
        )}
        {mode === "scan" &&
          (["ios", "android"] as const).map(
            (phone) =>
              live[phone] && (
                <a
                  key={phone}
                  className="download-dialog-link"
                  href={live[phone]}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {STORE_NAMES[phone]}
                  <ArrowIcon />
                </a>
              ),
          )}
        {mode === "store" && (device === "ios" || device === "android") && (
          <a
            className="download-split-main"
            href={live[device]}
            target="_blank"
            rel="noopener noreferrer"
          >
            {device === "ios" ? t("Open in the App Store") : t("Open in Google Play")}
          </a>
        )}
      </div>
    </section>
  );
}
