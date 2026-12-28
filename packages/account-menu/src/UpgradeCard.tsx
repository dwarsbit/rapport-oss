import { t as activeT } from "@scholarkit/i18n";
import { Illustration, type IllustrationName } from "@scholarkit/illustrations";
import type { MenuTranslator } from "./format";
import { euros, PLAN_PRICES, PRICING_URL, type PaidPlan } from "./plans";

export interface UpgradeCardProps {
  /** The cheapest plan with the feature. */
  plan: PaidPlan;
  illustration: IllustrationName;
  /** What you can do with the plan: "Create a team with Pro". */
  title: string;
  /** Up to three things the feature gives you, one line each. */
  lines: string[];
  /** Get Plus or Get Pro as a link to the account page's plans… */
  href?: string;
  /** …or as a button, for an app that opens the upgrade dialog. */
  onGet?: () => void;
  /** Opens a web address in the browser; the desktop apps pass theirs. Without it, a new tab. */
  openLink?: (url: string) => void;
  /** For pages that translate per request; the apps leave it out and get the active language. */
  translator?: Pick<MenuTranslator, "t">;
}

// Lucide's check (ISC).
const CheckIcon = () => (
  <svg
    viewBox="0 0 24 24"
    width={16}
    height={16}
    fill="none"
    stroke="currentColor"
    strokeWidth={2.2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

/**
 * In the place of a feature that needs Plus or Pro: a drawing, what the feature gives you, the
 * price and Get Plus or Get Pro. In a narrow panel the drawing goes on top. Without `href` and
 * `onGet`, as in the phone apps, it doesn't sell: no price and no buttons. It has no state, so
 * the account page renders it on the server.
 */
export function UpgradeCard({
  plan,
  illustration,
  title,
  lines,
  href,
  onGet,
  openLink,
  translator,
}: UpgradeCardProps) {
  const t = translator?.t ?? activeT;
  const price = PLAN_PRICES[plan];
  const sells = Boolean(href || onGet);
  const get = plan === "plus" ? t("Get Plus") : t("Get Pro");
  return (
    <div className="upgrade-card">
      <div className="upgrade-card-body">
        <div className="upgrade-card-drawing">
          <Illustration
            name={illustration}
            width={176}
            tint="var(--upgrade-card-tint)"
            paper="var(--upgrade-card-paper)"
          />
        </div>
        <div className="upgrade-card-text">
          <p className="upgrade-card-title">{title}</p>
          {sells && (
            <p className="upgrade-card-price">
              {price.student
                ? t("{price} a month, or {student} for students", {
                    price: euros(price.month),
                    student: euros(price.student.month),
                  })
                : t("{price} a month, or {year} a year", {
                    price: euros(price.month),
                    year: euros(price.year),
                  })}
            </p>
          )}
          <ul className="upgrade-card-lines">
            {lines.map((line) => (
              <li key={line}>
                <CheckIcon />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          {sells && (
            <div className="upgrade-card-actions">
              {onGet ? (
                <button type="button" className="upgrade-card-get" onClick={onGet}>
                  {get}
                </button>
              ) : (
                <a className="upgrade-card-get" href={href}>
                  {get}
                </a>
              )}
              <a
                className="upgrade-card-compare"
                href={PRICING_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={
                  openLink &&
                  ((event) => {
                    event.preventDefault();
                    openLink(PRICING_URL);
                  })
                }
              >
                {t("Compare all plans")}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
