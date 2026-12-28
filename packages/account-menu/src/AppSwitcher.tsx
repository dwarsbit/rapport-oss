import { isShown, type FeatureId } from "@scholarkit/features";
import { t as activeT, type Translator } from "@scholarkit/i18n";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { pageAddress, type WebApp } from "./addresses";

/** The apps in the list: those with projects, and the small ones that keep work in the browser. */
export type ListedApp =
  WebApp | "automata" | "figure" | "logic" | "formula" | "chart" | "molecule";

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
  formula: "/formula/",
  chart: "/chart/",
  molecule: "/molecule/",
};

/** The apps in the order of the Scholarkit home, with what each is for. */
const apps = ({
  t,
}: Pick<Translator, "t">): Array<{ app: ListedApp; name: string; about: string }> => [
  { app: "binder", name: "Binder", about: t("Collect and read your sources") },
  { app: "polemic", name: "Polemic", about: t("Write papers in LaTeX") },
  { app: "cursive", name: "Cursive", about: t("Notes, slides and tutorials") },
  { app: "waypoint", name: "Waypoint", about: t("Plan your courses and deadlines") },
  { app: "primer", name: "Primer", about: t("Practice for your exams") },
  { app: "rapport", name: "Rapport", about: t("Transcribe your interviews") },
  { app: "automata", name: "Automata", about: t("Build automata and grammars") },
  { app: "figure", name: "Figure", about: t("Draw diagrams for your papers") },
  { app: "logic", name: "Logic", about: t("Write proofs and truth tables") },
  { app: "formula", name: "Formula", about: t("Solve, plot and check formulas") },
  { app: "chart", name: "Chart", about: t("Make charts from your data") },
  { app: "molecule", name: "Molecule", about: t("Draw molecules and reactions") },
];

/** The apps that aren't for everyone yet: they are in the list for whom they show. */
const NEW: Partial<Record<ListedApp, FeatureId>> = {
  formula: "formula",
  chart: "chart",
  molecule: "molecule",
};
const isListed = (app: ListedApp, shown?: readonly string[]) => {
  const feature = NEW[app];
  return !feature || (shown ? shown.includes(feature) : isShown(feature));
};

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
  formula: "#1A8458",
  chart: "#A2499A",
  molecule: "#3065CC",
};

/** What stands on the page of each app's icon, as in its assets/app-icon.svg. */
const ON_PAGE: Record<ListedApp, ReactNode> = {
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
  automata: (
    <>
      <circle cx="512" cy="512" r="132" strokeWidth="46" />
      <circle cx="512" cy="512" r="62" fill="currentColor" stroke="none" />
    </>
  ),
  figure: (
    <g strokeWidth="39" strokeLinejoin="round">
      <rect x="365" y="366" width="164" height="134" rx="27" />
      <circle cx="596" cy="594" r="68" />
      <path d="M447 500 L447 550 A44 44 0 0 0 491 594 L528 594" />
    </g>
  ),
  logic: <path d="M410 372 L410 652 M410 512 L614 512" strokeWidth="57.68" />,
  formula: (
    <path
      d="M369 526 L413 526 L471 645 L549 380 L655 380"
      strokeWidth="52"
      strokeLinejoin="round"
    />
  ),
  chart: <path d="M414 641V530M512 641V383M610 641V459" strokeWidth="60" />,
  molecule: (
    <>
      <path
        d="M512 334L666.2 423V601L512 690L357.8 601V423Z"
        strokeWidth="46"
        strokeLinejoin="round"
      />
      <path d="M591.7 466V558" strokeWidth="42" />
    </>
  ),
};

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
    </svg>
  );
}

/** Scholarkit's icon: its four shapes on the off-white tile. The stylesheet has its dark version. */
const ScholarkitIcon = () => (
  <svg viewBox="0 0 256 256" aria-hidden className="app-switcher-icon" data-kit="">
    <rect data-part="tile" width="256" height="256" rx="58" fill="#FAFAFA" />
    <rect data-part="plum" x="59" y="59" width="62" height="62" rx="7" fill="#623E64" />
    <circle data-part="petrol" cx="166" cy="90" r="31" fill="#0F5B62" />
    <path
      data-part="rust"
      d="M66 135 H114 a7 7 0 0 1 7 7 V190 a7 7 0 0 1 -7 7 A55 55 0 0 1 59 142 a7 7 0 0 1 7 -7 Z"
      fill="#9A4A1C"
    />
    <path
      data-part="ochre"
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
  /** The app that is open; the Scholarkit home leaves it out. */
  app?: ListedApp;
  /** Its icon, as it shows at the top left: Scholarkit's own by default. */
  children?: ReactNode;
  /**
   * Opens a page of Scholarkit in the browser: the desktop apps pass theirs. Without it the rows
   * are links, and the first one goes to the Scholarkit home.
   */
  openPage?: (path: string) => void;
  /** The desktop app's own list, such as All binders, as the first row. */
  list?: { label: string; onSelect: () => void };
  /** Where the icon sits: the head of a sidebar, or a header across the window. */
  place?: "sidebar" | "header";
  /**
   * The new features this person sees (GET /api/features), from a page made on the server. The
   * apps leave it out: they asked as they started.
   */
  shown?: readonly string[];
  /** The page's own language; the active one by default. */
  translator?: Pick<Translator, "t">;
}

/**
 * The app's icon at the top left, the same in every app: it opens a list with the Scholarkit
 * home and all the apps, the open one checked. In the browser each row is a link, so it also
 * opens in a new tab. In the desktop apps the first row is the app's own list of projects, and
 * the other apps open in the browser. The Scholarkit home has it too, with Scholarkit's icon.
 */
export function AppSwitcher({
  app: current,
  children,
  openPage,
  list,
  place = "sidebar",
  shown,
  translator = { t: activeT },
}: AppSwitcherProps) {
  const { t } = translator;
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
        {children ?? <ScholarkitIcon />}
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
              aria-current={!current || undefined}
              onClick={close}
            >
              <ScholarkitIcon />
              <span className="app-switcher-text">{t("Scholarkit home")}</span>
              {!current && <CheckIcon />}
            </a>
          )}
          {(list || !openPage) && <div className="app-switcher-sep" />}
          {apps(translator)
            .filter(({ app }) => isListed(app, shown))
            .map(({ app, name, about }) => (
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
