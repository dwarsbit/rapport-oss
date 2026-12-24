import { formatNumber, msg, t as activeT, tn as activeTn } from "@scholarkit/i18n";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { RateExperience, RateIcon, useFeedback } from "./Feedback";
import { planName, type MenuTranslator } from "./format";

const ACTIVE: MenuTranslator = { t: activeT, tn: activeTn, formatNumber };

/** The longest message, in characters; the API refuses longer ones. */
export const SUPPORT_MESSAGE_MAX = 5000;

/** Where a message is sent from: the app, the account pages or the website. */
export type SupportApp =
  "polemic" | "cursive" | "binder" | "waypoint" | "rapport" | "account" | "website";

/** What the app knows about itself, for "Include details about the app". */
export interface SupportDetails {
  /** The app's version, such as "0.12.0". */
  version?: string;
  platform?: "desktop" | "web";
  /** Such as "macOS 15.2" or "Windows 11". */
  os?: string;
  /** In the browser only, such as "Firefox 147". */
  browser?: string;
}

/** What POST /api/support takes (`supportRequest` in @scholarkit/contracts). */
export interface SupportMessage {
  email?: string;
  topic: SupportTopic;
  message: string;
  app: SupportApp;
  details: SupportDetails | null;
}

export type SupportTopic = "question" | "problem" | "billing" | "privacy" | "idea";

const TOPICS: { value: SupportTopic; label: string }[] = [
  { value: "question", label: msg("Question") },
  { value: "problem", label: msg("Something doesn't work") },
  { value: "billing", label: msg("Plans and billing") },
  { value: "privacy", label: msg("Privacy and my data") },
  { value: "idea", label: msg("Idea") },
];

const APP_NAMES: Record<SupportApp, string> = {
  polemic: "Polemic",
  cursive: "Cursive",
  binder: "Binder",
  waypoint: "Waypoint",
  rapport: "Rapport",
  account: "Scholarkit",
  website: "Scholarkit",
};

/**
 * The details an app can tell about itself: its version, desktop or browser, the operating
 * system and, in the browser, which one. From the user agent, which is all a page can read;
 * macOS's version isn't in it.
 */
export function systemDetails(
  version: string,
  platform: "desktop" | "web",
  userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent,
): SupportDetails {
  const os = /Windows NT 10/.test(userAgent)
    ? "Windows"
    : /iPhone|iPad/.test(userAgent)
      ? "iOS"
      : /Android/.test(userAgent)
        ? "Android"
        : /Mac OS X|Macintosh/.test(userAgent)
          ? "macOS"
          : /CrOS/.test(userAgent)
            ? "ChromeOS"
            : /Linux/.test(userAgent)
              ? "Linux"
              : undefined;
  const found = [
    ["Edge", /Edg\/(\d+)/],
    ["Firefox", /Firefox\/(\d+)/],
    ["Chrome", /Chrome\/(\d+)/],
    ["Safari", /Version\/(\d+)[.\d]* .*Safari\//],
  ] as const;
  let browser: string | undefined;
  if (platform === "web")
    for (const [name, pattern] of found) {
      const match = pattern.exec(userAgent);
      if (match) {
        browser = `${name} ${match[1]}`;
        break;
      }
    }
  return {
    version,
    platform,
    ...(os ? { os } : {}),
    ...(browser ? { browser } : {}),
  };
}

export interface ContactSupportProps {
  app: SupportApp;
  /** The signed-in account; null when nobody is signed in, and the form asks for an address. */
  account: { email: string } | null;
  /** The account's plan, free, plus or pro, shown with the details. */
  plan?: string | null;
  details: SupportDetails;
  /** Sends the message to POST /api/support; throws an Error with the message to show. */
  send: (message: SupportMessage) => Promise<void>;
  onClose: () => void;
  /** For pages that translate per request; the apps leave it out and get the active language. */
  translator?: MenuTranslator;
}

// Lucide's x, chevron-down and circle-check (ISC).
const ICON = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
const CloseIcon = () => (
  <svg {...ICON} width={16} height={16} strokeWidth={2}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);
const ChevronIcon = () => (
  <svg {...ICON} width={16} height={16} strokeWidth={2} className="support-select-icon">
    <path d="m6 9 6 6 6-6" />
  </svg>
);
const SentIcon = () => (
  <svg {...ICON} width={20} height={20} strokeWidth={2}>
    <circle cx="12" cy="12" r="10" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

/** The details as one line: "Cursive 0.12.0 · browser: Firefox 147 · macOS 15.2 · Plus plan". */
export function detailsLine(
  app: SupportApp,
  details: SupportDetails,
  account: { email: string } | null,
  plan: string | null | undefined,
  translator: MenuTranslator = ACTIVE,
): string {
  const { t } = translator;
  const parts = [
    [APP_NAMES[app], details.version].filter(Boolean).join(" "),
    details.platform === "desktop"
      ? t("desktop app")
      : details.platform === "web"
        ? details.browser
          ? t("browser: {browser}", { browser: details.browser })
          : t("browser")
        : null,
    details.os,
    account && plan ? t("{plan} plan", { plan: planName(plan, translator) }) : null,
    account ? t("account {email}", { email: account.email }) : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

/**
 * Contact support, the same in every app: what it is about, the message, and the app's details
 * when the sender leaves them in. Signed out, it asks for an address to reply to. The app sends
 * it (`send`), in the browser with the session and in the desktop app through the app.
 */
export function ContactSupportDialog({
  app,
  account,
  plan,
  details,
  send,
  onClose,
  translator = ACTIVE,
}: ContactSupportProps) {
  const { t } = translator;
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState<SupportTopic>("question");
  const [message, setMessage] = useState("");
  const [include, setInclude] = useState(true);
  const [state, setState] = useState<"form" | "sending" | "sent">("form");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState("sending");
    setProblem(null);
    try {
      await send({
        ...(account ? {} : { email: email.trim() }),
        topic,
        message: message.trim(),
        app,
        details: include ? details : null,
      });
      setState("sent");
    } catch (error) {
      setProblem(
        error instanceof Error && error.message
          ? error.message
          : t("Your message could not be sent. Try again later."),
      );
      setState("form");
    }
  }

  const left = SUPPORT_MESSAGE_MAX - message.length;

  return (
    <dialog
      ref={ref}
      className="upgrade-dialog support-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && state !== "sending") onClose();
      }}
    >
      <button
        type="button"
        className="upgrade-dialog-close"
        aria-label={t("Close")}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
      {state === "sent" ? (
        <div className="support-sent" role="status">
          <span className="support-sent-icon">
            <SentIcon />
          </span>
          <h2 id={`${id}-title`} className="upgrade-dialog-title">
            {t("Message sent")}
          </h2>
          <p>
            {account
              ? t("We've emailed a copy to {email}.", { email: account.email })
              : t("We'll reply to {email}.", { email: email.trim() })}{" "}
            {t("We usually reply within two working days.")}
          </p>
          <button type="button" className="support-button" onClick={onClose} autoFocus>
            {t("Close")}
          </button>
        </div>
      ) : (
        <form className="support-form" onSubmit={(event) => void submit(event)}>
          <div className="support-head">
            <h2 id={`${id}-title`} className="upgrade-dialog-title">
              {t("Contact support")}
            </h2>
            <p className="upgrade-dialog-sentence">
              {t(
                "Ask a question, report a problem or tell us about an idea. We usually reply within two working days.",
              )}
            </p>
          </div>
          {!account && (
            <label className="support-field">
              <span>{t("Your email")}</span>
              <input
                type="email"
                required
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
          )}
          <label className="support-field">
            <span>{t("About")}</span>
            <span className="support-select">
              <select
                value={topic}
                onChange={(event) => setTopic(event.target.value as SupportTopic)}
              >
                {TOPICS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(option.label)}
                  </option>
                ))}
              </select>
              <ChevronIcon />
            </span>
          </label>
          <label className="support-field">
            <span>{t("Message")}</span>
            <textarea
              required
              rows={6}
              maxLength={SUPPORT_MESSAGE_MAX}
              autoFocus={account !== null}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            {left < 500 && (
              <span className="support-hint">
                {t("{count} characters left", { count: formatNumber(left) })}
              </span>
            )}
          </label>
          <div className="support-details">
            <label className="support-check">
              <input
                type="checkbox"
                checked={include}
                onChange={(event) => setInclude(event.target.checked)}
              />
              {t("Include details about the app")}
            </label>
            {include && (
              <p className="support-details-line">
                {detailsLine(app, details, account, plan, translator)}
              </p>
            )}
          </div>
          {problem && (
            <p className="support-problem" role="alert">
              {problem}
            </p>
          )}
          <div className="support-foot">
            <p className="support-hint">
              {account
                ? t("We reply to {email}.", { email: account.email })
                : t("No account needed.")}
            </p>
            <button type="button" className="support-button" onClick={onClose}>
              {t("Cancel")}
            </button>
            <button
              type="submit"
              className="support-button"
              data-primary=""
              disabled={state === "sending" || !message.trim()}
            >
              {state === "sending" ? t("Sending…") : t("Send")}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

type SupportSetup = Omit<ContactSupportProps, "onClose"> & {
  /** Opens a web address in the browser, for the help menu's guide; the desktop apps pass theirs. */
  openLink?: (url: string) => void;
};

const Support = createContext<{
  open: () => void;
  openLink?: (url: string) => void;
} | null>(null);

/**
 * Lets any part of an app open Contact support with `useContactSupport`: the help menu, the
 * account menu, a menu bar item. The app gives what the dialog needs once, here.
 */
export function SupportProvider({
  children,
  openLink,
  ...setup
}: SupportSetup & { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Support.Provider value={{ open: () => setOpen(true), openLink }}>
      {children}
      {open && <ContactSupportDialog {...setup} onClose={() => setOpen(false)} />}
    </Support.Provider>
  );
}

/** Opens Contact support; null outside a SupportProvider. */
export function useContactSupport(): (() => void) | null {
  return useContext(Support)?.open ?? null;
}

// Lucide's circle-help, signpost, book-open, life-buoy and external-link (ISC).
const HelpIcon = () => (
  <svg {...ICON} width={16} height={16} strokeWidth={2}>
    <circle cx="12" cy="12" r="10" />
    <path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5" />
    <path d="M12 17h.01" />
  </svg>
);
const SignpostIcon = () => (
  <svg {...ICON} width={14} height={14} strokeWidth={2}>
    <path d="M12 13v8" />
    <path d="M12 3v3" />
    <path d="M2.354 10.354a1.207 1.207 0 0 1 0-1.708l2.06-2.06A2 2 0 0 1 5.828 6h12.344a2 2 0 0 1 1.414.586l2.06 2.06a1.207 1.207 0 0 1 0 1.708l-2.06 2.06a2 2 0 0 1-1.414.586H5.828a2 2 0 0 1-1.414-.586z" />
  </svg>
);
const BookIcon = () => (
  <svg {...ICON} width={14} height={14} strokeWidth={2}>
    <path d="M12 5v16" />
    <path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z" />
  </svg>
);
const BuoyIcon = () => (
  <svg {...ICON} width={14} height={14} strokeWidth={2}>
    <circle cx="12" cy="12" r="10" />
    <path d="m4.93 4.93 4.24 4.24" />
    <path d="m14.83 9.17 4.24-4.24" />
    <path d="m14.83 14.83 4.24 4.24" />
    <path d="m9.17 14.83-4.24 4.24" />
    <circle cx="12" cy="12" r="4" />
  </svg>
);
const KeysIcon = () => (
  <svg {...ICON} width={14} height={14} strokeWidth={2}>
    <path d="M10 8h.01" />
    <path d="M12 12h.01" />
    <path d="M14 8h.01" />
    <path d="M16 12h.01" />
    <path d="M18 8h.01" />
    <path d="M6 8h.01" />
    <path d="M7 16h10" />
    <path d="M8 12h.01" />
    <rect width="20" height="16" x="2" y="4" rx="2" />
  </svg>
);
const CodeIcon = () => (
  <svg {...ICON} width={14} height={14} strokeWidth={2}>
    <path d="m16 18 6-6-6-6" />
    <path d="m8 6-6 6 6 6" />
  </svg>
);
const InfoIcon = () => (
  <svg {...ICON} width={14} height={14} strokeWidth={2}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 16v-4" />
    <path d="M12 8h.01" />
  </svg>
);
const ExternalIcon = () => (
  <svg {...ICON} width={14} height={14} strokeWidth={2}>
    <path d="M15 3h6v6" />
    <path d="M10 14 21 3" />
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </svg>
);

export interface HelpMenuProps {
  /** The app's guide on the website: "Polemic documentation" and its address. */
  guide: { label: string; url: string };
  /** The address of the app's Getting started tutorial in the docs, first in the menu. */
  start?: string;
  /** Opens the app's list of keyboard shortcuts; there is no row without it. */
  onShortcuts?: () => void;
  /** The app's public repository on GitHub, for "Source code on GitHub"; no row without it. */
  source?: string;
  /** "About Polemic" at the foot of the menu, where the app has an About dialog. */
  about?: { label: string; onSelect: () => void };
  /**
   * Opens a web address in the browser; the desktop apps pass theirs. Without it, the
   * SupportProvider's, else a new tab.
   */
  openLink?: (url: string) => void;
  /** For pages that translate per request; the apps leave it out and get the active language. */
  translator?: MenuTranslator;
  /**
   * Which way the menu opens from the button: up along the sidebar (start), up and back (end),
   * or out beside it, for an icon rail such as Polemic's (side).
   */
  align?: "start" | "end" | "side";
}

/**
 * The help button next to Settings at the foot of the sidebar, the same in every app: the app's
 * guide on the website, its keyboard shortcuts, its source code, Rate your experience (inside a FeedbackProvider)
 * and Contact support (inside a SupportProvider).
 */
export function HelpMenu({
  guide,
  start,
  onShortcuts,
  source,
  about,
  openLink: own,
  translator = ACTIVE,
  align = "start",
}: HelpMenuProps) {
  const { t } = translator;
  const support = useContext(Support);
  const contact = support?.open ?? null;
  const openLink = own ?? support?.openLink;
  const feedback = useFeedback();
  const [open, setOpen] = useState(false);
  // "Rate your experience…" turns the menu into the rating panel, by the same button.
  const [rating, setRating] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const close = () => {
    setOpen(false);
    setRating(false);
  };

  useEffect(() => {
    if (!open) return;
    // A click elsewhere closes the menu, but not the rating panel, which may hold a message.
    const away = (event: PointerEvent) => {
      if (!rating && !root.current?.contains(event.target as Node)) close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    root.current
      ?.querySelector<HTMLElement>(rating ? '[role="radio"]' : '[role="menuitem"]')
      ?.focus();
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open, rating]);

  return (
    <div ref={root} className="help-menu" data-align={align}>
      <button
        type="button"
        className="help-menu-trigger"
        aria-label={t("Help")}
        title={t("Help")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <HelpIcon />
      </button>
      {open && rating && feedback && (
        <div className="help-menu-pop feedback-pop">
          <RateExperience
            translator={translator}
            {...feedback}
            source="menu"
            onClose={close}
          />
        </div>
      )}
      {open && !rating && (
        <div id={menuId} role="menu" className="help-menu-pop">
          {start && (
            <a
              role="menuitem"
              className="account-menu-item"
              href={start}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                setOpen(false);
                if (!openLink) return;
                event.preventDefault();
                openLink(start);
              }}
            >
              <SignpostIcon />
              <span className="account-menu-grow">{t("Getting started")}</span>
              <ExternalIcon />
            </a>
          )}
          <a
            role="menuitem"
            className="account-menu-item"
            href={guide.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              setOpen(false);
              if (!openLink) return;
              event.preventDefault();
              openLink(guide.url);
            }}
          >
            <BookIcon />
            <span className="account-menu-grow">{guide.label}</span>
            <ExternalIcon />
          </a>
          {onShortcuts && (
            <button
              type="button"
              role="menuitem"
              className="account-menu-item"
              onClick={() => {
                setOpen(false);
                onShortcuts();
              }}
            >
              <KeysIcon />
              <span className="account-menu-grow">{t("Keyboard shortcuts")}</span>
            </button>
          )}
          {source && (
            <a
              role="menuitem"
              className="account-menu-item"
              href={source}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                setOpen(false);
                if (!openLink) return;
                event.preventDefault();
                openLink(source);
              }}
            >
              <CodeIcon />
              <span className="account-menu-grow">{t("Source code on GitHub")}</span>
              <ExternalIcon />
            </a>
          )}
          {(feedback || contact) && <div className="account-menu-sep" />}
          {feedback && (
            <button
              type="button"
              role="menuitem"
              className="account-menu-item"
              onClick={() => setRating(true)}
            >
              <RateIcon />
              <span className="account-menu-grow">{t("Rate your experience…")}</span>
            </button>
          )}
          {contact && (
            <button
              type="button"
              role="menuitem"
              className="account-menu-item"
              onClick={() => {
                setOpen(false);
                contact();
              }}
            >
              <BuoyIcon />
              <span className="account-menu-grow">{t("Contact support…")}</span>
            </button>
          )}
          {about && (
            <>
              <div className="account-menu-sep" />
              <button
                type="button"
                role="menuitem"
                className="account-menu-item"
                onClick={() => {
                  setOpen(false);
                  about.onSelect();
                }}
              >
                <InfoIcon />
                <span className="account-menu-grow">{about.label}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** The account menu's row for Contact support. */
export { BuoyIcon as SupportIcon };
