import { formatNumber, msg, t as activeT, tn as activeTn } from "@scholarkit/i18n";
import { useEffect, useId, useRef, useState } from "react";
import type { MenuTranslator } from "./format";
import {
  euros,
  PLAN_PRICES,
  type PaidPlan,
  type PlanInterval,
  type UpgradeChoice,
} from "./plans";

const ACTIVE: MenuTranslator = { t: activeT, tn: activeTn, formatNumber };

/** The website's pricing page, where Compare all plans goes. */
export const PRICING_URL = "https://scholarkit.app/pricing";

/** A line of what the plan adds; id names it, so a feature's own line can take its place. */
export type PlanLineId =
  | "assistant"
  | "study"
  | "papers"
  | "plus-storage"
  | "plus-sharing"
  | "sharing"
  | "more-assistant"
  | "learners"
  | "pro-storage";

/** What each plan adds, in the order the dialog lists it. */
export const PLAN_LINES: Record<PaidPlan, { id: PlanLineId; text: string }[]> = {
  plus: [
    { id: "assistant", text: msg("The assistant on our model, in every app") },
    {
      id: "study",
      text: msg("Practice in Primer, syllabus import and drafted plans in Waypoint"),
    },
    { id: "papers", text: msg("Paper search by title or author, in every app") },
    { id: "plus-sharing", text: msg("Share a project with up to 2 people") },
    { id: "plus-storage", text: msg("5 GB of storage") },
  ],
  pro: [
    { id: "sharing", text: msg("Share projects with no limit on people") },
    { id: "more-assistant", text: msg("3 AI credits a month, for every app") },
    { id: "learners", text: msg("Learner accounts and grading on Cursive sites") },
    { id: "pro-storage", text: msg("25 GB of storage") },
  ],
};

export interface UpgradeDialogProps {
  /** The plan to offer: the cheapest one with the feature. */
  plan: PaidPlan;
  /** The feature that needs the plan, as a pill and in the title: "Practice". Left out from the account menu. */
  feature?: string;
  /** One sentence on what the feature does; without one, what the plan adds. */
  sentence?: string;
  /** The feature in a few words, as the first line, marked: "Practice in Primer, from your notes and readings". */
  highlight?: string;
  /** The plan's line the highlight stands in for, so it isn't listed twice. */
  replaces?: PlanLineId;
  /** In place of the usual title, such as when Plus's share of the assistant ran out. */
  title?: string;
  /** Get Plus or Get Pro: the app opens the account page with the choice. */
  onChoose: (choice: UpgradeChoice) => void;
  onClose: () => void;
  /** Where Compare all plans goes; the website's pricing page by default. */
  pricingUrl?: string;
  /** Opens a web address in the browser; the desktop apps pass theirs. Without it, a new tab. */
  openLink?: (url: string) => void;
  /** For pages that translate per request; the apps leave it out and get the active language. */
  translator?: MenuTranslator;
}

// Lucide's x, check, sparkles and arrow-up-right (ISC).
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
const CheckIcon = () => (
  <svg {...ICON} width={15} height={15} strokeWidth={2.4}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const SparkIcon = () => (
  <svg {...ICON} width={13} height={13} strokeWidth={2}>
    <path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" />
    <path d="M20 2v4" />
    <path d="M22 4h-4" />
    <circle cx="4" cy="20" r="2" />
  </svg>
);
const ArrowIcon = () => (
  <svg {...ICON} width={14} height={14} strokeWidth={2}>
    <path d="M7 7h10v10" />
    <path d="M7 17 17 7" />
  </svg>
);

/**
 * Asks to upgrade where a feature needs Plus or Pro, and from the account menu's Upgrade row:
 * the feature, the plan's price monthly or yearly, the student price on Plus, what the plan adds
 * and Get Plus or Get Pro. The app opens the account page with the choice; paying happens there.
 * The colors are the page's own tokens, so each app shows it in its own color.
 */
export function UpgradeDialog({
  plan,
  feature,
  sentence,
  highlight,
  replaces,
  title,
  onChoose,
  onClose,
  pricingUrl = PRICING_URL,
  openLink,
  translator = ACTIVE,
}: UpgradeDialogProps) {
  const { t } = translator;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const sentenceId = useId();
  const [interval, setPeriod] = useState<PlanInterval>("month");
  const [student, setStudent] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    // The dialog itself takes the focus, so no button shows a ring before a key is pressed.
    dialog.focus();
  }, []);

  const name = plan === "plus" ? t("Plus") : t("Pro");
  const price = PLAN_PRICES[plan];
  const asStudent = student && price.student !== undefined;
  const amount = asStudent ? price.student![interval] : price[interval];
  const lines = PLAN_LINES[plan]
    .filter((line) => line.id !== replaces)
    .slice(0, highlight ? 3 : 4);

  const heading =
    title ??
    (feature
      ? t("Get {feature} and more with {plan}", { feature, plan: name })
      : t("Get more with {plan}", { plan: name }));
  const about =
    sentence ??
    (plan === "plus"
      ? t(
          "The assistant on our model, paper search and more room for your projects, in every app.",
        )
      : t(
          "Share your projects, use the assistant more and get the most room for your projects.",
        ));

  const intervals: { value: PlanInterval; label: string }[] = [
    { value: "month", label: t("Monthly") },
    { value: "year", label: t("Yearly · 2 months free") },
  ];

  return (
    <dialog
      ref={ref}
      className="upgrade-dialog"
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={sentenceId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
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
      <div className="upgrade-dialog-head">
        {feature && (
          <span className="upgrade-dialog-pill">
            <SparkIcon />
            {feature}
          </span>
        )}
        <h2 id={titleId} className="upgrade-dialog-title">
          {heading}
        </h2>
        <p id={sentenceId} className="upgrade-dialog-sentence">
          {about}
        </p>
      </div>
      <div className="upgrade-dialog-plan">
        <div className="upgrade-dialog-price-row">
          <p>
            <span className="upgrade-dialog-price">{euros(amount)}</span>
            <span className="upgrade-dialog-period">
              {" "}
              {interval === "month" ? t("/month") : t("/year")}
            </span>
          </p>
          <div
            role="radiogroup"
            aria-label={t("Billing period")}
            className="upgrade-dialog-seg"
          >
            {intervals.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={interval === value}
                onClick={() => setPeriod(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {price.student && (
          <label className="upgrade-dialog-student">
            <input
              type="checkbox"
              checked={student}
              onChange={(event) => setStudent(event.target.checked)}
            />
            {interval === "month"
              ? t("I'm a student: {price} a month", {
                  price: euros(price.student.month),
                })
              : t("I'm a student: {price} a year", {
                  price: euros(price.student.year),
                })}
          </label>
        )}
        <ul className="upgrade-dialog-lines">
          {highlight && (
            <li data-highlight="">
              <CheckIcon />
              <span>{highlight}</span>
            </li>
          )}
          {lines.map((line) => (
            <li key={line.id}>
              <CheckIcon />
              <span>{t(line.text)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="upgrade-dialog-foot">
        <button
          type="button"
          className="upgrade-dialog-get"
          onClick={() => onChoose({ plan, interval, student: asStudent })}
        >
          {plan === "plus" ? t("Get Plus") : t("Get Pro")}
        </button>
        <a
          className="upgrade-dialog-compare"
          href={pricingUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => {
            if (!openLink) return;
            event.preventDefault();
            openLink(pricingUrl);
          }}
        >
          {t("Compare all plans")}
          <ArrowIcon />
        </a>
      </div>
    </dialog>
  );
}
