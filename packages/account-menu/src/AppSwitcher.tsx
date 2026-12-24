import { t } from "@scholarkit/i18n";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { pageAddress, type WebApp } from "./addresses";

/** The apps in the list: those with projects, and the small ones that keep work in the browser. */
export type ListedApp = WebApp | "automata" | "figure" | "logic";

/** Each app's start page, as a page of Scholarkit (see pageAddress). */
const START: Record<ListedApp, string> = {
  binder: "/binder/projects",
  polemic: "/polemic/projects",
  cursive: "/cursive/projects",
  waypoint: "/waypoint/projects",
  primer: "/primer/",
  rapport: "/rapport/",
  automata: "/automata/",
  figure: "/figure/",
  logic: "/logic/",
};

/** The apps in the order of the Scholarkit home, with what each is for. */
const apps = (): Array<{ app: ListedApp; name: string; about: string }> => [
  { app: "binder", name: "Binder", about: t("Collect and read your sources") },
  { app: "polemic", name: "Polemic", about: t("Write papers in LaTeX") },
  { app: "cursive", name: "Cursive", about: t("Notes, slides and tutorials") },
  { app: "waypoint", name: "Waypoint", about: t("Plan your courses and deadlines") },
  { app: "primer", name: "Primer", about: t("Practice for your exams") },
  { app: "rapport", name: "Rapport", about: t("Transcribe your interviews") },
  { app: "automata", name: "Automata", about: t("Build automata and grammars") },
  { app: "figure", name: "Figure", about: t("Draw diagrams for your papers") },
  { app: "logic", name: "Logic", about: t("Write proofs and truth tables") },
];

/** The first of the smaller apps: a divider sets them apart, as the home page does. */
const FIRST_SMALL: ListedApp = "rapport";

const COLORS: Record<ListedApp, string> = {
  binder: "#0F5B62",
  polemic: "#623E64",
  cursive: "#9A4A1C",
  waypoint: "#B5841C",
  primer: "#4E6B2A",
  rapport: "#34508A",
  automata: "#6C5BB3",
  figure: "#B64466",
  logic: "#2C7899",
};

/** What stands on the icon of each app with a page on it, as in its assets/app-icon.svg. */
const ON_PAGE: Record<WebApp, ReactNode> = {
  binder: [386, 512, 638].map((cy) => (
    <circle key={cy} cx="372" cy={cy} r="34" fill="currentColor" stroke="none" />
  )),
  polemic: <path d="M430.4 376.1 L593.6 647.9" strokeWidth="57.68" />,
  cursive: (
    <path
      d="M512 362 L512 662 M382 437 L642 587 M382 587 L642 437"
      strokeWidth="57.68"
    />
  ),
  waypoint: (
    <>
      <path
        d="M372 632 L512 412 L652 582"
        strokeWidth="40"
        strokeLinejoin="round"
        strokeDasharray="1 70"
      />
      <circle cx="372" cy="632" r="44" fill="currentColor" stroke="none" />
      <circle cx="512" cy="412" r="44" fill="currentColor" stroke="none" />
      <circle cx="652" cy="582" r="44" strokeWidth="30" />
    </>
  ),
  primer: (
    <>
      <path
        d="M437 450 A75 75 0 1 1 548 516 Q512 536 512 572"
        strokeWidth="57.68"
        strokeLinejoin="round"
      />
      <circle cx="512" cy="652" r="33" fill="currentColor" stroke="none" />
    </>
  ),
  rapport: (
    <path
      d="M402 472 L402 552 M457 412 L457 612 M512 362 L512 662 M567 432 L567 592 M622 482 L622 542"
      strokeWidth="40"
    />
  ),
};

/** The small apps' icons have no page: an off-white sign on the tile, on a grid of 32. */
const ON_TILE: Record<Exclude<ListedApp, WebApp>, ReactNode> = {
  automata: (
    <g transform="translate(6 6) scale(.2)" fill="#FAFAFA" stroke="none">
      <path
        fillRule="evenodd"
        d="M0 50a50 50 0 1 1 100 0a50 50 0 1 1-100 0zM15 50a35 35 0 1 0 70 0a35 35 0 1 0-70 0z"
      />
      <circle cx="50" cy="50" r="22" />
    </g>
  ),
  figure: (
    <g stroke="#FAFAFA" strokeWidth="2.3" strokeLinejoin="round">
      <rect x="6.5" y="7" width="10" height="8" rx="1.8" />
      <circle cx="21.5" cy="21.5" r="4.2" />
      <path d="M11.5 15v3.5a3 3 0 0 0 3 3h2.5" />
    </g>
  ),
  logic: <path d="M10 7v18M10 16h13" stroke="#FAFAFA" strokeWidth="3" />,
};

const hasPage = (app: ListedApp): app is WebApp => app in ON_PAGE;

/** An app's icon in its own color, in light and in dark mode. */
export function AppIcon({ app }: { app: ListedApp }) {
  return (
    <svg
      viewBox="100 100 824 824"
      aria-hidden
      className="app-switcher-icon"
      color={COLORS[app]}
      stroke="currentColor"
      strokeLinecap="round"
      fill="none"
    >
      <rect
        x="100"
        y="100"
        width="824"
        height="824"
        rx="185.4"
        fill="currentColor"
        stroke="none"
      />
      {hasPage(app) ? (
        <>
          <rect
            x="256.56"
            y="256.56"
            width="510.88"
            height="510.88"
            rx="85.828"
            fill="#FAFAFA"
            stroke="none"
          />
          {ON_PAGE[app]}
        </>
      ) : (
        <g transform="translate(100 100) scale(25.75)">{ON_TILE[app]}</g>
      )}
    </svg>
  );
}

/** Scholarkit's icon: its four shapes on the off-white tile. */
const ScholarkitIcon = () => (
  <svg viewBox="0 0 256 256" aria-hidden className="app-switcher-icon" data-kit="">
    <rect width="256" height="256" rx="58" fill="#FAFAFA" />
    <rect x="59" y="59" width="62" height="62" rx="7" fill="#623E64" />
    <circle cx="166" cy="90" r="31" fill="#0F5B62" />
    <path
      d="M66 135 H114 a7 7 0 0 1 7 7 V190 a7 7 0 0 1 -7 7 A55 55 0 0 1 59 142 a7 7 0 0 1 7 -7 Z"
      fill="#9A4A1C"
    />
    <path
      d="M135 166 a31 31 0 0 1 62 0 V190 a7 7 0 0 1 -7 7 H142 a7 7 0 0 1 -7 -7 Z"
      fill="#B5841C"
    />
  </svg>
);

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

// Lucide's check, external-link and folder-open (ISC).
const CheckIcon = () => (
  <svg {...ICON} className="app-switcher-check">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const ExternalIcon = () => (
  <svg {...ICON} className="app-switcher-external">
    <path d="M15 3h6v6" />
    <path d="M10 14 21 3" />
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </svg>
);
const FolderIcon = () => (
  <svg {...ICON} className="app-switcher-folder">
    <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
  </svg>
);

export interface AppSwitcherProps {
  /** The app that is open; null for one that isn't in the list yet. */
  app: ListedApp | null;
  /** Its icon, as it shows at the top left. */
  children: ReactNode;
  /**
   * Opens a page of Scholarkit in the browser: the desktop apps pass theirs. Without it the rows
   * are links, and the first one goes to the Scholarkit home.
   */
  openPage?: (path: string) => void;
  /** The desktop app's own list, such as All binders, as the first row. */
  list?: { label: string; onSelect: () => void };
  /** Where the icon sits: the head of a sidebar, or a header across the window. */
  place?: "sidebar" | "header";
}

/**
 * The app's icon at the top left, the same in every app: it opens a list with the Scholarkit
 * home and all the apps, the open one checked. In the browser each row is a link, so it also
 * opens in a new tab. In the desktop apps the first row is the app's own list of projects, and
 * the other apps open in the browser.
 */
export function AppSwitcher({
  app: current,
  children,
  openPage,
  list,
  place = "sidebar",
}: AppSwitcherProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [
      ...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
    ];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "ArrowDown" ? at + 1 : at < 0 ? items.length - 1 : at - 1;
    items[(next + items.length) % items.length]?.focus();
  };

  const close = () => setOpen(false);

  /** A row: a link in the browser, a button in the desktop apps. */
  const row = (page: string, content: ReactNode, isCurrent = false) => {
    const shared = {
      role: "menuitem",
      className: "app-switcher-item",
      "aria-current": isCurrent || undefined,
    };
    return openPage ? (
      <button
        type="button"
        {...shared}
        onClick={() => {
          close();
          // The open app is already here.
          if (!isCurrent) openPage(page);
        }}
      >
        {content}
      </button>
    ) : (
      <a href={pageAddress(page)} {...shared} onClick={close}>
        {content}
      </a>
    );
  };

  return (
    <div ref={root} className="app-switcher" data-place={place} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t("Scholarkit apps")}
        title={t("Scholarkit apps")}
        className="app-switcher-trigger"
        onClick={() => setOpen(!open)}
      >
        {children}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t("Scholarkit apps")}
          className="app-switcher-card"
        >
          {list && (
            <button
              type="button"
              role="menuitem"
              className="app-switcher-item"
              data-first=""
              onClick={() => {
                close();
                list.onSelect();
              }}
            >
              <FolderIcon />
              <span>{list.label}</span>
            </button>
          )}
          {!openPage && (
            <a
              href={pageAddress("/")}
              role="menuitem"
              className="app-switcher-item"
              data-first=""
              onClick={close}
            >
              <ScholarkitIcon />
              <span>{t("Scholarkit home")}</span>
            </a>
          )}
          {(list || !openPage) && <div className="app-switcher-sep" />}
          {apps().map(({ app, name, about }) => (
            <Fragment key={app}>
              {app === FIRST_SMALL && <div className="app-switcher-sep" />}
              <div role="none">
                {row(
                  START[app],
                  <>
                    <AppIcon app={app} />
                    <span className="app-switcher-text">
                      <span className="app-switcher-name">{name}</span>
                      <span className="app-switcher-about">{about}</span>
                    </span>
                    {app === current ? <CheckIcon /> : openPage && <ExternalIcon />}
                  </>,
                  app === current,
                )}
              </div>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
