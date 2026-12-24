import { formatNumber, t as activeT, tn as activeTn } from "@scholarkit/i18n";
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
import type { MenuTranslator } from "./format";

const ACTIVE: MenuTranslator = { t: activeT, tn: activeTn, formatNumber };

/** The longest message with a rating, in characters; the API refuses longer ones. */
export const FEEDBACK_MESSAGE_MAX = 2000;
/** How long into a session before the app may show its card. */
export const ASK_AFTER_MS = 2 * 60 * 1000;
/** How often to look again while a dialog is open, so the card never covers one. */
const RETRY_MS = 30 * 1000;
/** How long "Thanks for telling us." stays before the panel closes. */
const THANKS_MS = 2000;

export type FeedbackApp =
  "binder" | "polemic" | "cursive" | "waypoint" | "primer" | "rapport";
export type FeedbackRating = "bad" | "good" | "great";

/** What POST /api/feedback takes (`feedbackRequest` in @scholarkit/contracts). */
export interface FeedbackSubmission {
  app: FeedbackApp;
  /** null: the card was closed without a rating. */
  rating: FeedbackRating | null;
  source: "menu" | "card";
  message?: string;
  mayReply?: boolean;
  version?: string;
}

const APP_NAMES: Record<FeedbackApp, string> = {
  binder: "Binder",
  polemic: "Polemic",
  cursive: "Cursive",
  waypoint: "Waypoint",
  primer: "Primer",
  rapport: "Rapport",
};

export interface FeedbackSetup {
  app: FeedbackApp;
  /** The signed-in account: "You can reply to me at …". */
  account: { email: string };
  /** The app's version, such as "0.14.0". */
  version?: string;
  /** Sends the rating to POST /api/feedback; throws an Error with the message to show. */
  send: (feedback: FeedbackSubmission) => Promise<void>;
  /**
   * Asks GET /api/feedback/prompt whether the app shows its card now. Without it, the app
   * never asks on its own and the help menu is the only way to rate.
   */
  shouldAsk?: () => Promise<boolean>;
  /** For tests: how long into the session before asking. */
  askAfterMs?: number;
  translator?: MenuTranslator;
}

// Lucide's face-slightly-frowning, smile, laugh, message-square-heart and x (ISC).
const ICON = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
const BadIcon = () => (
  <svg {...ICON} strokeWidth={2}>
    <path d="M15 10V9" />
    <path d="M9 10V9" />
    <path d="M9 16a5 5 0 0 1 6 0" />
    <circle cx="12" cy="12" r="10" />
  </svg>
);
const GoodIcon = () => (
  <svg {...ICON} strokeWidth={2}>
    <path d="M15 10V9" />
    <path d="M16.472 15a6 6 0 0 1-8.943 0" />
    <path d="M9 10V9" />
    <circle cx="12" cy="12" r="10" />
  </svg>
);
const GreatIcon = () => (
  <svg {...ICON} strokeWidth={2}>
    <path d="M15 10V9" />
    <path d="M7.084 14.302a5.12 5.12 0 0 0 9.833 0 .24.24 0 0 0-.235-.302H7.32a.24.24 0 0 0-.235.302" />
    <path d="M9 10V9" />
    <circle cx="12" cy="12" r="10" />
  </svg>
);
/** The help menu's "Rate your experience…" row. */
export const RateIcon = () => (
  <svg {...ICON} width={14} height={14} strokeWidth={2}>
    <path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" />
    <path d="M7.5 9.5c0 .687.265 1.383.697 1.844l3.009 3.264a1.14 1.14 0 0 0 .407.314 1 1 0 0 0 .783-.004 1.14 1.14 0 0 0 .398-.31l3.008-3.264A2.77 2.77 0 0 0 16.5 9.5 2.5 2.5 0 0 0 12 8a2.5 2.5 0 0 0-4.5 1.5" />
  </svg>
);
const CloseIcon = () => (
  <svg {...ICON} width={16} height={16} strokeWidth={2}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);

const RATINGS: { value: FeedbackRating; Icon: () => ReactNode }[] = [
  { value: "bad", Icon: BadIcon },
  { value: "good", Icon: GoodIcon },
  { value: "great", Icon: GreatIcon },
];

function ratingLabel(rating: FeedbackRating, { t }: MenuTranslator) {
  return rating === "bad" ? t("Bad") : rating === "good" ? t("Good") : t("Great");
}

/** The question under a rating, which fits it. */
function followUp(rating: FeedbackRating, { t }: MenuTranslator) {
  return rating === "bad"
    ? t("What went wrong?")
    : rating === "good"
      ? t("What would make it better?")
      : t("What do you like most?");
}

export interface RateExperienceProps extends FeedbackSetup {
  /** menu: in the help menu's popover; card: the card the app shows on its own. */
  source: "menu" | "card";
  /** Closes the panel: after sending, or with the cross. */
  onClose: () => void;
}

/**
 * Rate your experience: Bad, Good or Great, then an optional message that fits the rating and
 * "You can reply to me". The same in the help menu's popover and in the card. In the card, the
 * cross before a rating tells the server it was closed, so it waits before asking again; after
 * a rating, the cross and Skip send the rating alone.
 */
export function RateExperience({
  app,
  account,
  version,
  send,
  source,
  onClose,
  translator = ACTIVE,
}: RateExperienceProps) {
  const { t } = translator;
  const id = useId();
  const [rating, setRating] = useState<FeedbackRating | null>(null);
  const [message, setMessage] = useState("");
  const [mayReply, setMayReply] = useState(false);
  const [state, setState] = useState<"form" | "sending" | "sent">("form");
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const card = source === "card";

  useEffect(() => {
    if (rating) field.current?.focus();
  }, [rating]);
  useEffect(() => {
    if (state !== "sent") return;
    const timer = setTimeout(onClose, THANKS_MS);
    return () => clearTimeout(timer);
  }, [state, onClose]);

  async function submit(withMessage: boolean) {
    setState("sending");
    setProblem(null);
    const text = withMessage ? message.trim() : "";
    try {
      await send({
        app,
        rating,
        source,
        ...(text ? { message: text, mayReply } : {}),
        ...(version ? { version } : {}),
      });
      setState(rating ? "sent" : "form");
      if (!rating) onClose();
    } catch (error) {
      setProblem(
        error instanceof Error && error.message
          ? error.message
          : t("Your rating could not be sent. Try again later."),
      );
      setState("form");
    }
  }

  /** The cross: nothing in the menu; in the card, closed or the rating alone. */
  function close() {
    if (!card || state === "sent") return onClose();
    void submit(false);
  }

  const title = card
    ? t("How is {app} going so far?", { app: APP_NAMES[app] })
    : t("How is {app} working for you?", { app: APP_NAMES[app] });
  const left = FEEDBACK_MESSAGE_MAX - message.length;

  if (state === "sent")
    return (
      <div className="feedback-panel" data-source={source}>
        <p className="feedback-thanks" role="status">
          {t("Thanks for telling us.")}
        </p>
      </div>
    );

  return (
    <form
      className="feedback-panel"
      data-source={source}
      aria-labelledby={`${id}-title`}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void submit(true);
      }}
    >
      <button
        type="button"
        className="feedback-close"
        aria-label={t("Close")}
        disabled={state === "sending"}
        onClick={close}
      >
        <CloseIcon />
      </button>
      <h2 id={`${id}-title`} className="feedback-title">
        {title}
      </h2>
      {card && (
        <p className="feedback-sentence">
          {t("One tap tells us what to work on next.")}
        </p>
      )}
      <div className="feedback-ratings" role="radiogroup" aria-label={title}>
        {RATINGS.map(({ value, Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={rating === value}
            className="feedback-rating"
            disabled={state === "sending"}
            onClick={() => setRating(value)}
          >
            <Icon />
            <span>{ratingLabel(value, translator)}</span>
          </button>
        ))}
      </div>
      {rating && (
        <>
          <label className="feedback-field">
            <span>
              {followUp(rating, translator)}{" "}
              <span className="feedback-optional">{t("(optional)")}</span>
            </span>
            <textarea
              ref={field}
              rows={3}
              maxLength={FEEDBACK_MESSAGE_MAX}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            {left < 200 && (
              <span className="feedback-hint">
                {t("{count} characters left", { count: formatNumber(left) })}
              </span>
            )}
          </label>
          <label className="support-check feedback-reply">
            <input
              type="checkbox"
              checked={mayReply}
              onChange={(event) => setMayReply(event.target.checked)}
            />
            {t("You can reply to me at {email}", { email: account.email })}
          </label>
          {problem && (
            <p className="feedback-problem" role="alert">
              {problem}
            </p>
          )}
          <div className="feedback-foot">
            {card && (
              <button
                type="button"
                className="support-button"
                data-quiet=""
                disabled={state === "sending"}
                onClick={() => void submit(false)}
              >
                {t("Skip")}
              </button>
            )}
            <button
              type="submit"
              className="support-button"
              data-primary=""
              disabled={state === "sending"}
            >
              {state === "sending" ? t("Sending…") : t("Send")}
            </button>
          </div>
        </>
      )}
      {!rating && problem && (
        <p className="feedback-problem" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}

const Feedback = createContext<FeedbackSetup | null>(null);

/**
 * Rate your experience in an app: the help menu's "Rate your experience…" row (HelpMenu reads
 * this), and the card the app shows on its own when `shouldAsk` says so, a while into the
 * session and never over an open dialog. Signed in only: leave it out when nobody is.
 */
export function FeedbackProvider({
  children,
  account,
  ...rest
}: Omit<FeedbackSetup, "account"> & {
  /** The signed-in account; null leaves rating out (signed out in a desktop app). */
  account: { email: string } | null;
  children?: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  const { shouldAsk, askAfterMs = ASK_AFTER_MS, translator = ACTIVE } = rest;
  const { t } = translator;
  const ask = useRef(shouldAsk);
  useEffect(() => {
    ask.current = shouldAsk;
  });
  const email = account?.email ?? null;
  const setup: FeedbackSetup | null = email ? { ...rest, account: { email } } : null;

  useEffect(() => {
    if (!email || !ask.current) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const look = () => {
      if (stopped) return;
      // Never over a dialog: look again a little later.
      if (
        document.querySelector("dialog[open], [role='dialog'], [role='alertdialog']")
      ) {
        timer = setTimeout(look, RETRY_MS);
        return;
      }
      void ask.current?.().then(
        (yes) => {
          if (!stopped && yes) setAsking(true);
        },
        () => {},
      );
    };
    timer = setTimeout(look, askAfterMs);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [askAfterMs, email]);

  return (
    <Feedback.Provider value={setup}>
      {children}
      {asking && setup && (
        <aside className="feedback-card" aria-label={t("Rate your experience")}>
          <RateExperience {...setup} source="card" onClose={() => setAsking(false)} />
        </aside>
      )}
    </Feedback.Provider>
  );
}

/** The provider's setup, for the help menu; null outside a FeedbackProvider. */
export function useFeedback(): FeedbackSetup | null {
  return useContext(Feedback);
}
