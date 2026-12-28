/**
 * The paid plans' prices, the same on the website's pricing page, in the upgrade dialog of every
 * app and on the account page. Stripe charges what its prices say: change both together.
 * No imports, so the website can read it without the menu's dependencies.
 */

export type PaidPlan = "plus" | "pro";
export type PlanInterval = "month" | "year";

export interface PlanPrice {
  month: number;
  year: number;
  /** Plus at the student price; Pro has none. */
  student?: { month: number; year: number };
}

/** In whole euros, including VAT. A year costs about ten months: two months free. */
export const PLAN_PRICES: Record<PaidPlan, PlanPrice> = {
  plus: { month: 12, year: 119, student: { month: 6, year: 59 } },
  pro: { month: 29, year: 289 },
};

/** The website's pricing page, where Compare all plans goes. */
export const PRICING_URL = "https://scholarkit.app/pricing";

/** "€12". */
export const euros = (amount: number): string => `€${amount}`;

/** An extra AI credit, in whole euros including VAT; Stripe's one-time price says the same. */
export const CREDIT_PRICE = 9;

/** AI credits a month by plan. */
export const PLAN_CREDITS: Record<PaidPlan, number> = { plus: 1, pro: 3 };

/**
 * What one credit is about, on its own: each example uses the whole credit. Estimates at the
 * models' list prices; long documents and long conversations use more.
 */
export const CREDIT_EXAMPLES = {
  transcriptionHours: 20,
  scannedPages: 1100,
  assistantQuestions: 300,
} as const;

/**
 * How a usage bar is coloured by the share used, 0 to 1: orange (warning) from 80%, red
 * (danger) from 90%, else the app's own colour.
 */
export function usageLevel(share: number): "warning" | "danger" | undefined {
  // Shares come from divisions such as 1 - 0.3 / 3, which land just under the line.
  const percent = Math.round(share * 1000) / 10;
  if (percent >= 90) return "danger";
  return percent >= 80 ? "warning" : undefined;
}

/** The account page's AI card with the dialog to buy credits open. */
export const CREDITS_PATH = "/account?buy=credits#ai";

/** What someone picked in the upgrade dialog, for the account page to start from. */
export interface UpgradeChoice {
  plan: PaidPlan;
  interval: PlanInterval;
  student: boolean;
}

/** The account page's plan card, with the choice in the address: /account?plan=plus&interval=month#plan. */
export function planPath(choice?: UpgradeChoice): string {
  if (!choice) return "/account#plan";
  const query = new URLSearchParams({ plan: choice.plan, interval: choice.interval });
  if (choice.student && choice.plan === "plus") query.set("student", "1");
  return `/account?${query.toString()}#plan`;
}

/** The choice back from the address; a value this version doesn't know is left out. */
export function readPlanChoice(
  params: Record<string, string | string[] | undefined>,
): Partial<UpgradeChoice> {
  const one = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value : undefined;
  };
  const choice: Partial<UpgradeChoice> = {};
  const plan = one("plan");
  if (plan === "plus" || plan === "pro") choice.plan = plan;
  const interval = one("interval");
  if (interval === "month" || interval === "year") choice.interval = interval;
  if (one("student") === "1" && choice.plan !== "pro") choice.student = true;
  return choice;
}
