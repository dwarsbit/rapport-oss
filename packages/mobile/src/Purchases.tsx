import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { BillingResponse, StoreOfferResponse } from "@scholarkit/contracts";
import {
  PLAN_LINES,
  readPlanChoice,
  type UpgradeChoice,
} from "@scholarkit/account-menu";
import { t, tn } from "@scholarkit/i18n";
import { ChevronRight } from "lucide-react";
import { Segmented } from "./Parts";
import { Sheet } from "./Sheet";
import {
  yearlySaving,
  type PhoneStore,
  type ProductName,
  type StorePrice,
  type StorePurchase,
  type StoreServer,
} from "./store";

/** The app's name and what it needs to buy, open pages and say what changed. */
export interface PurchasesProps {
  server: StoreServer;
  /** The phone's store; null while it loads or where there is none. */
  store: PhoneStore | null;
  /** The app's own bundle id or package name: com.dwarsbit.waypoint. */
  bundleId: string;
  /** Opens a web address in the system browser. */
  openLink: (url: string) => void;
  /** Opens the account page at a path, in the system browser. */
  openAccountPage: (path: string) => void;
  /** After a purchase: the plan the server now gives, so the app can show it. */
  onPlan?: (plan: string) => void;
}

/**
 * An app's own words for the plans sheet, where something it does asked for a plan: Rapport's
 * "Transcribing comes with Plus" after Send on Free.
 */
export interface PlanWords {
  title: string;
  sub: string;
  /** What each plan gives for it, in place of the plan's usual lines. */
  lines?: Partial<Record<"plus" | "pro", string[]>>;
}

type Open =
  | { kind: "plan"; choice: Partial<UpgradeChoice>; words?: PlanWords }
  | { kind: "credits" }
  | { kind: "delete" }
  | null;

/** Where the store's own pages and our terms are. */
const TERMS_URL = "https://scholarkit.app/terms";
const PRIVACY_URL = "https://scholarkit.app/privacy";
const APPS: Record<string, string> = {
  binder: "Binder",
  cursive: "Cursive",
  waypoint: "Waypoint",
  rapport: "Rapport",
  primer: "Primer",
};

/** The plan, what the app may sell and the store's prices; null for what can't be read now. */
async function fetchState(server: StoreServer, store: PhoneStore | null) {
  const [billing, offer] = await Promise.all([
    server.billing().catch(() => null),
    store ? server.offer(store.platform).catch(() => null) : null,
  ]);
  const prices: Partial<Record<ProductName, StorePrice>> =
    store && offer ? await store.prices(offer.products).catch(() => ({})) : {};
  return { billing, offer, prices };
}

/** "3 January", in the app's language. */
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long" });

/**
 * Buying plans and AI credits in the phone app: the plan's rows for the Account section, and the
 * sheets they open. The plan is changed only where it was bought; credits can be bought on any
 * paid plan. `open` takes the account page's paths the upgrade dialog and the account menu hand
 * out, so every Upgrade and Buy AI credits in the app ends up here.
 */
export function usePurchases(props: PurchasesProps) {
  const { server, store } = props;
  const [opened, setOpened] = useState<Open>(null);
  const [billing, setBilling] = useState<BillingResponse | null>(null);
  const [offer, setOffer] = useState<StoreOfferResponse | null>(null);
  const [prices, setPrices] = useState<Partial<Record<ProductName, StorePrice>>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchState(server, store).then((state) => {
        setBilling(state.billing);
        setOffer(state.offer);
        setPrices(state.prices);
      }),
    [server, store],
  );

  useEffect(() => {
    let live = true;
    void fetchState(server, store).then((state) => {
      if (!live) return;
      setBilling(state.billing);
      setOffer(state.offer);
      setPrices(state.prices);
    });
    return () => {
      live = false;
    };
  }, [server, store]);

  const open = useCallback((path: string, words?: PlanWords) => {
    const [address, query = ""] = path.split("#")[0]!.split("?");
    const params = Object.fromEntries(new URLSearchParams(query));
    if (address === "/account" && params.buy === "credits")
      setOpened({ kind: "credits" });
    else setOpened({ kind: "plan", choice: readPlanChoice(params), words });
  }, []);

  /** Hands a finished purchase to the server; the answer is what the account now has. */
  const finish = async (purchase: StorePurchase) => {
    const answer = await server.purchased(store!.platform, purchase);
    props.onPlan?.(answer.plan);
    await load();
    return answer;
  };

  const restore = async () => {
    if (!store) return;
    setProblem(null);
    try {
      const found = await store.restore();
      for (const one of found) await finish(one).catch(() => null);
      await load();
      setProblem(
        found.length
          ? null
          : t("We found no purchases for this {store} account.", {
              store: storeName(store),
            }),
      );
    } catch {
      setProblem(
        t("The store couldn't look up your purchases. Try again in a moment."),
      );
    }
  };

  const manage = () => {
    if (!store) return;
    const sub = billing?.subscription;
    const own = sub?.source === (store.platform === "ios" ? "apple" : "google");
    const product =
      own && sub?.plan ? planProduct(sub.plan, sub.student, sub.interval) : undefined;
    props.openLink(
      store.manageAddress(
        props.bundleId,
        product && offer ? offer.products[product] : undefined,
      ),
    );
  };

  const sheets: ReactNode =
    opened?.kind === "plan" && offer && store ? (
      <PlanSheet
        offer={offer}
        prices={prices}
        store={store}
        choice={opened.choice}
        words={opened.words}
        onBuy={async (name, price) => {
          const purchase = await store.buy(
            offer.products[name],
            "plan",
            offer.accountToken,
            price,
          );
          if (!purchase) return false;
          if (purchase.pending) throw new Error(pendingText());
          await finish(purchase);
          setOpened(null);
          return true;
        }}
        onRestore={restore}
        openLink={props.openLink}
        onClose={() => setOpened(null)}
      />
    ) : opened?.kind === "credits" && offer && store ? (
      <CreditsSheet
        prices={prices}
        store={store}
        canBuy={offer.canBuyCredits}
        onBuy={async (pack) => {
          const purchase = await store.buy(
            offer.products[pack],
            "credit",
            offer.accountToken,
          );
          if (!purchase) return false;
          if (purchase.pending) throw new Error(pendingText());
          await finish(purchase);
          setOpened(null);
          return true;
        }}
        onClose={() => setOpened(null)}
      />
    ) : opened?.kind === "delete" ? (
      <DeleteSheet
        billing={billing}
        store={store}
        onManage={manage}
        onDelete={() => {
          setOpened(null);
          // Signing in there comes back to the confirmation, open (apps/account's account page).
          props.openAccountPage("/account?confirm=delete");
        }}
        onClose={() => setOpened(null)}
      />
    ) : opened && !offer ? (
      <Sheet title={t("Upgrade your plan")} onClose={() => setOpened(null)}>
        <p className="phone-fine">
          {t("Nothing is for sale in this app right now. Try again later.")}
        </p>
      </Sheet>
    ) : null;

  const rows: ReactNode = (
    <PlanRows
      billing={billing}
      offer={offer}
      store={store}
      problem={problem}
      onUpgrade={() => setOpened({ kind: "plan", choice: {} })}
      onCredits={() => setOpened({ kind: "credits" })}
      onManage={manage}
      onRestore={restore}
      onDelete={() => setOpened({ kind: "delete" })}
    />
  );

  return { open, sheets, rows, reload: load };
}

/** The product name of a plan, to open its page in Google Play. */
function planProduct(
  plan: "plus" | "pro",
  student: boolean,
  interval: "month" | "year" | null,
): ProductName {
  const yearly = interval === "year";
  if (plan === "pro") return yearly ? "proYearly" : "proMonthly";
  if (student) return yearly ? "plusStudentYearly" : "plusStudentMonthly";
  return yearly ? "plusYearly" : "plusMonthly";
}

const storeName = (store: PhoneStore) =>
  store.platform === "ios" ? t("Apple") : t("Google Play");

const pendingText = () =>
  t("Your purchase is waiting on the payment. Your plan starts once it's paid.");

/** Who bills the plan, as the Billed row says it. */
function billedBy(billing: BillingResponse | null): string | null {
  const sub = billing?.subscription;
  if (!sub || billing?.plan === "free") return null;
  if (sub.source === "stripe") return t("On the web");
  const store = sub.source === "apple" ? t("Apple") : t("Google Play");
  const app = sub.app ? APPS[sub.app] : null;
  return app ? t("{store}, in {app}", { store, app }) : store;
}

/** The plan's rows in the Account section. */
function PlanRows({
  billing,
  offer,
  store,
  problem,
  onUpgrade,
  onCredits,
  onManage,
  onRestore,
  onDelete,
}: {
  billing: BillingResponse | null;
  offer: StoreOfferResponse | null;
  store: PhoneStore | null;
  problem: string | null;
  onUpgrade: () => void;
  onCredits: () => void;
  onManage: () => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const sub = billing?.subscription;
  const paid = billing && billing.plan !== "free";
  const billed = billedBy(billing);
  const ownStore =
    store && sub && sub.source === (store.platform === "ios" ? "apple" : "google");
  const when = sub?.endsAt
    ? { label: t("Ends"), value: day(sub.endsAt) }
    : sub?.renewsAt
      ? { label: t("Renews"), value: day(sub.renewsAt) }
      : null;
  const appName = sub?.app ? APPS[sub.app] : null;
  const note = !paid
    ? null
    : sub?.source === "stripe"
      ? t("You change or cancel this plan where you bought it, on the web.")
      : ownStore && offer?.canBuyPlan
        ? null
        : appName && store
          ? store.platform === "ios"
            ? t(
                "You bought this plan in {app}, so you change it there or in your iPhone's Settings. It works in every app.",
                { app: appName },
              )
            : t(
                "You bought this plan in {app}, so you change it there or in Google Play. It works in every app.",
                { app: appName },
              )
          : null;

  return (
    <div className="phone-plan">
      {billed && <Row label={t("Billed")} value={billed} />}
      {paid && when && <Row label={when.label} value={when.value} />}
      {offer?.canBuyPlan && billing?.plan !== "pro" && (
        <Row
          label={billing?.plan === "plus" ? t("Change plan") : t("Upgrade")}
          onPress={onUpgrade}
          tinted
        />
      )}
      {ownStore && <Row label={t("Manage subscription")} onPress={onManage} />}
      {note && <p className="phone-plan-note">{note}</p>}
      {offer?.canBuyCredits && (
        <Row label={t("Buy AI credits")} onPress={onCredits} tinted />
      )}
      {store && <Row label={t("Restore purchases")} onPress={onRestore} />}
      <Row label={t("Delete account")} onPress={onDelete} danger />
      {problem && <p className="phone-plan-note">{problem}</p>}
    </div>
  );
}

function Row({
  label,
  value,
  onPress,
  tinted,
  danger,
}: {
  label: string;
  value?: string;
  onPress?: () => void;
  tinted?: boolean;
  danger?: boolean;
}) {
  const tone = danger ? "danger" : tinted ? "tinted" : undefined;
  if (!onPress)
    return (
      <div className="phone-plan-row">
        <span>{label}</span>
        <span className="phone-plan-value">{value}</span>
      </div>
    );
  return (
    <button type="button" className="phone-plan-row" data-tone={tone} onClick={onPress}>
      <span>{label}</span>
      {!tone && <ChevronRight aria-hidden />}
    </button>
  );
}

type Tier = "plus" | "pro";

/** The plan sheet: Plus or Pro, by month or year, at the store's prices. */
export function PlanSheet({
  offer,
  prices,
  store,
  choice,
  words,
  onBuy,
  onRestore,
  openLink,
  onClose,
}: {
  offer: StoreOfferResponse;
  prices: Partial<Record<ProductName, StorePrice>>;
  store: PhoneStore;
  choice: Partial<UpgradeChoice>;
  words?: PlanWords;
  /** Buys the product; false when the person closed the store's sheet. */
  onBuy: (name: ProductName, price?: StorePrice) => Promise<boolean>;
  onRestore: () => Promise<void>;
  openLink: (url: string) => void;
  onClose: () => void;
}) {
  const onPlus = offer.plan === "plus";
  const [tier, setTier] = useState<Tier>(onPlus ? "pro" : (choice.plan ?? "plus"));
  const [interval, setInterval] = useState<"month" | "year">(
    choice.interval ?? "month",
  );
  const [student, setStudent] = useState(Boolean(choice.student && offer.student));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const name = (plan: Tier): ProductName =>
    plan === "pro"
      ? interval === "month"
        ? "proMonthly"
        : "proYearly"
      : student
        ? interval === "month"
          ? "plusStudentMonthly"
          : "plusStudentYearly"
        : interval === "month"
          ? "plusMonthly"
          : "plusYearly";
  const saving = yearlySaving(prices.plusMonthly, prices.plusYearly);
  const per = (price?: StorePrice) =>
    price
      ? interval === "month"
        ? t("{price} / month", { price: price.label })
        : t("{price} / year", { price: price.label })
      : "";
  const studentPrice =
    prices[interval === "month" ? "plusStudentMonthly" : "plusStudentYearly"];
  const chosen = prices[name(tier)];
  const tiers: Tier[] = onPlus ? ["pro"] : ["plus", "pro"];

  const buy = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await onBuy(name(tier), chosen);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={words?.title ?? (onPlus ? t("Move to Pro") : t("Upgrade your plan"))}
      onClose={onClose}
    >
      <p className="phone-sheet-sub">
        {words?.sub ?? t("For every Scholarkit app, on all your devices.")}
      </p>
      <Segmented
        label={t("Billing period")}
        chosen={interval}
        onChoose={setInterval}
        options={[
          { id: "month", label: t("Monthly") },
          {
            id: "year",
            label: saving
              ? t("Yearly · save {percent}%", { percent: saving })
              : t("Yearly"),
          },
        ]}
      />
      <div className="phone-plans" role="radiogroup" aria-label={t("Plan")}>
        {tiers.map((plan) => (
          <button
            key={plan}
            type="button"
            role="radio"
            aria-checked={tier === plan}
            className="phone-plan-option"
            onClick={() => setTier(plan)}
          >
            <span className="phone-plan-option-head">
              <b>{plan === "plus" ? t("Plus") : t("Pro")}</b>
              <span>{per(prices[name(plan)])}</span>
            </span>
            <ul>
              {words?.lines?.[plan]
                ? words.lines[plan].map((line) => <li key={line}>{line}</li>)
                : PLAN_LINES[plan]
                    .slice(0, 3)
                    .map((line) => <li key={line.id}>{t(line.text)}</li>)}
            </ul>
          </button>
        ))}
      </div>
      {offer.student && tier === "plus" && studentPrice && (
        <label className="phone-plan-student">
          <input
            type="checkbox"
            checked={student}
            onChange={(event) => setStudent(event.target.checked)}
          />
          {interval === "month"
            ? t("I'm a student: Plus for {price} a month", {
                price: studentPrice.label,
              })
            : t("I'm a student: Plus for {price} a year", {
                price: studentPrice.label,
              })}
        </label>
      )}
      {problem && <p className="phone-problem">{problem}</p>}
      <button
        type="button"
        className="phone-button phone-primary"
        disabled={busy || !chosen}
        onClick={() => void buy()}
      >
        {busy
          ? t("Waiting for {store}…", { store: storeName(store) })
          : tier === "plus"
            ? t("Subscribe to Plus")
            : t("Subscribe to Pro")}
      </button>
      <div className="phone-plan-links">
        <button type="button" className="phone-link" onClick={() => void onRestore()}>
          {t("Restore purchases")}
        </button>
        <button
          type="button"
          className="phone-link"
          onClick={() => openLink(TERMS_URL)}
        >
          {t("Terms")}
        </button>
        <button
          type="button"
          className="phone-link"
          onClick={() => openLink(PRIVACY_URL)}
        >
          {t("Privacy")}
        </button>
      </div>
      <p className="phone-fine">
        {store.platform === "ios"
          ? interval === "month"
            ? t(
                "Billed to your Apple account. Renews every month until you cancel it in Settings, at least 24 hours before it renews.",
              )
            : t(
                "Billed to your Apple account. Renews every year until you cancel it in Settings, at least 24 hours before it renews.",
              )
          : interval === "month"
            ? t(
                "Billed to your Google account. Renews every month until you cancel it in Google Play.",
              )
            : t(
                "Billed to your Google account. Renews every year until you cancel it in Google Play.",
              )}
      </p>
    </Sheet>
  );
}

/** The credit packs and how many credits each holds. */
const PACK_SIZES: Array<[ProductName, number]> = [
  ["credit", 1],
  ["credits5", 5],
  ["credits10", 10],
];

/** Buying AI credits: a pack of 1, 5 or 10, as one store purchase. */
export function CreditsSheet({
  prices,
  store,
  canBuy,
  onBuy,
  onClose,
}: {
  prices: Partial<Record<ProductName, StorePrice>>;
  store: PhoneStore;
  canBuy: boolean;
  /** Buys the pack; false when the person closed the store's sheet. */
  onBuy: (pack: ProductName) => Promise<boolean>;
  onClose: () => void;
}) {
  const [pack, setPack] = useState<ProductName>("credit");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const size = PACK_SIZES.find(([name]) => name === pack)![1];
  const price = prices[pack];
  const buy = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await onBuy(pack);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet title={t("Buy AI credits")} onClose={onClose}>
      <p className="phone-sheet-sub">
        {canBuy
          ? t("For when your monthly AI runs out. They work in every Scholarkit app.")
          : t(
              "AI credits are for Plus and Pro. Upgrade first, then buy more when you need them.",
            )}
      </p>
      {canBuy && (
        <Segmented
          label={t("Credits")}
          chosen={pack}
          onChoose={setPack}
          options={PACK_SIZES.map(([name, credits]) => ({
            id: name,
            label: tn(credits, "{count} credit", "{count} credits"),
          }))}
        />
      )}
      {problem && <p className="phone-problem">{problem}</p>}
      {canBuy && (
        <button
          type="button"
          className="phone-button phone-primary"
          disabled={busy || !price}
          onClick={() => void buy()}
        >
          {busy
            ? t("Waiting for {store}…", { store: storeName(store) })
            : tn(
                size,
                "Buy {count} credit for {price}",
                "Buy {count} credits for {price}",
                {
                  price: price?.label ?? "",
                },
              )}
        </button>
      )}
      <p className="phone-fine">
        {store.platform === "ios"
          ? t(
              "Billed to your Apple account. Credits don't expire. We use your monthly AI first.",
            )
          : t(
              "Billed to your Google account. Credits don't expire. We use your monthly AI first.",
            )}
      </p>
    </Sheet>
  );
}

/** Before deleting the account: a store plan keeps being billed until it's cancelled there. */
export function DeleteSheet({
  billing,
  store,
  onManage,
  onDelete,
  onClose,
}: {
  billing: BillingResponse | null;
  store: PhoneStore | null;
  onManage: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const sub = billing?.subscription;
  const storeBilled =
    billing?.plan !== "free" &&
    sub &&
    (sub.source === "apple" || sub.source === "google") &&
    sub.status !== "cancelled" &&
    sub.status !== "expired";
  const plan = sub?.plan === "pro" ? t("Pro") : t("Plus");
  const own = store && sub?.source === (store.platform === "ios" ? "apple" : "google");
  return (
    <Sheet title={t("Delete your account?")} onClose={onClose}>
      <p className="phone-sheet-sub">
        {t(
          "Everything in your Scholarkit account goes: projects, files and your plan. You confirm it on the account page: sign in there, and the confirmation opens.",
        )}
      </p>
      {storeBilled && (
        <div className="phone-plan-warning" role="note">
          <b>{t("Cancel {plan} first", { plan })}</b>
          {sub.source === "apple"
            ? t(
                "Apple keeps billing your subscription until you cancel it. Deleting your account doesn't cancel it.",
              )
            : t(
                "Google Play keeps billing your subscription until you cancel it. Deleting your account doesn't cancel it.",
              )}
        </div>
      )}
      {storeBilled && own && (
        <button type="button" className="phone-button" onClick={onManage}>
          {t("Manage subscription")}
        </button>
      )}
      <button type="button" className="phone-button phone-danger" onClick={onDelete}>
        {t("Continue to delete")}
      </button>
    </Sheet>
  );
}
