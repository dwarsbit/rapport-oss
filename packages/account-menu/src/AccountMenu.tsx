import {
  formatDate as activeFormatDate,
  formatNumber,
  t as activeT,
  tn as activeTn,
} from "@scholarkit/i18n";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  formatBytes,
  formatCredits,
  initialsOf,
  planName,
  upgradeFrom,
  type AccountUsage,
  type MenuTranslator,
} from "./format";
import { NotificationBell } from "./NotificationBell";
import { CREDITS_PATH, planPath, usageLevel } from "./plans";
import { SupportIcon, useContactSupport } from "./ContactSupport";
import { UpgradeDialog } from "./UpgradeDialog";

const ACTIVE: MenuTranslator = {
  t: activeT,
  tn: activeTn,
  formatNumber,
  formatDate: activeFormatDate,
};

/** Who is signed in, as the menu shows them. */
export interface MenuAccount {
  name: string;
  email: string;
  /** The sign-in photo, as a URL the app can show; without one the avatar shows the initials. */
  photo?: string | null;
}

/** A row an app adds above Manage account, such as syncing the open project in the desktop apps. */
export interface MenuAction {
  label: string;
  icon: ReactNode;
  /** The menu closes when it resolves, and shows the error when it throws. */
  run: () => Promise<void>;
}

export interface AccountMenuProps {
  /** The signed-in account; null while its name can't be fetched. */
  account: MenuAccount | null;
  /** The plan as /api/me gives it; the usage's plan wins once the menu has opened. */
  plan?: string | null;
  /** Fetches GET /api/usage; called each time the menu opens, as compiles and uploads add up meanwhile. */
  loadUsage?: () => Promise<AccountUsage | null>;
  /** Why the account can't be fetched now (offline, expired sign-in). */
  problem?: string | null;
  /** A line about the open project, above its actions: "This project syncs with your account." */
  note?: string;
  actions?: MenuAction[];
  onManage: () => void;
  /** Whether the account page opens in the browser, outside the app. */
  external?: boolean;
  /**
   * Opens the account page at this path: the plan card, with what was picked in the upgrade
   * dialog that the Upgrade row opens, or the AI card to buy credits. Without it there are no
   * Upgrade and Buy credits rows.
   */
  onUpgrade?: (path: string) => void;
  /**
   * Whether `onUpgrade` sells plans and credits in the app itself, as the phone apps do through
   * their store. The Buy credits row then doesn't look like a link to the browser, and the card
   * in the settings leaves it out: the phone's purchases have their own row under it.
   */
  sellsInApp?: boolean;
  /** Opens a web address in the browser, such as the pricing page; the desktop apps pass theirs. */
  openLink?: (url: string) => void;
  /**
   * Whether Upgrade opens the upgrade dialog with Scholarkit's plans; false for another server,
   * whose plans differ: then Upgrade opens its account page.
   */
  upgradeDialog?: boolean;
  onSignOut: () => Promise<void> | void;
  /** Where the avatar sits: the end of a header, or a row at the foot of a list. */
  place?: "header" | "row";
  /** For pages that translate per request; the apps leave it out and get the active language. */
  translator?: MenuTranslator;
}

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

// Lucide's user-round, log-out, external-link and circle-arrow-up (ISC).
const UserIcon = () => (
  <svg {...ICON}>
    <circle cx="12" cy="8" r="5" />
    <path d="M20 21a8 8 0 0 0-16 0" />
  </svg>
);
const SignOutIcon = () => (
  <svg {...ICON}>
    <path d="m16 17 5-5-5-5" />
    <path d="M21 12H9" />
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
  </svg>
);
const ExternalIcon = () => (
  <svg {...ICON}>
    <path d="M15 3h6v6" />
    <path d="M10 14 21 3" />
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
  </svg>
);
const CreditsIcon = () => (
  <svg {...ICON}>
    <circle cx="12" cy="12" r="10" />
    <path d="M8 12h8" />
    <path d="M12 8v8" />
  </svg>
);

const UpgradeIcon = () => (
  <svg {...ICON}>
    <circle cx="12" cy="12" r="10" />
    <path d="m16 12-4-4-4 4" />
    <path d="M12 16V8" />
  </svg>
);

/** The sign-in photo, else the initials on the app's color, else a person icon. */
export function Avatar({
  name,
  photo,
  size = "sm",
}: {
  name?: string;
  photo?: string | null;
  /** xs 20px (a list row), sm 28px (a header), md 36px (the menu), lg 56px (the account page). */
  size?: "xs" | "sm" | "md" | "lg";
}) {
  // The photo that failed to load; a new one is tried again.
  const [broken, setBroken] = useState<string | null>(null);
  if (photo && broken !== photo) {
    return (
      <img
        src={photo}
        alt=""
        className="account-menu-avatar"
        data-size={size}
        referrerPolicy="no-referrer"
        onError={() => setBroken(photo)}
      />
    );
  }
  const initials = name ? initialsOf(name) : "";
  return (
    <span
      aria-hidden
      className="account-menu-avatar"
      data-size={size}
      data-empty={initials ? undefined : ""}
    >
      {initials || <UserIcon />}
    </span>
  );
}

function Meter({
  label,
  value,
  share,
  note,
}: {
  label: string;
  value: string;
  /** The share used, 0 to 1; no bar without it. */
  share?: number;
  /** Shown under the bar once it is orange or red. */
  note?: string;
}) {
  const level = share === undefined ? undefined : usageLevel(share);
  return (
    <div className="account-menu-meter" data-level={level}>
      <div className="account-menu-meter-head">
        <span className="account-menu-meter-label">{label}</span>
        <span className="account-menu-meter-value">{value}</span>
      </div>
      {share !== undefined && (
        <div className="account-menu-track">
          <div
            className="account-menu-fill"
            style={{ width: `${Math.min(100, Math.max(2, share * 100))}%` }}
          />
        </div>
      )}
      {level && note && <p className="account-menu-note">{note}</p>}
    </div>
  );
}

/** The cloud compile meter's label for the plan's period; a server without periods counts per day. */
function compileLabel(
  period: AccountUsage["compile"]["period"],
  { t }: MenuTranslator,
): string {
  if (period === "month") return t("Cloud compile this month");
  if (period === "week") return t("Cloud compile this week");
  return t("Cloud compile today");
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** When a limit resets: how long until then in the last week, before that the date (in UTC, as the server counts). */
function resetNote(
  resetsAt: string,
  { t, tn, formatDate = activeFormatDate }: MenuTranslator,
): string {
  const at = new Date(resetsAt);
  const left = at.getTime() - Date.now();
  if (left < DAY) {
    const hours = Math.max(1, Math.ceil(left / HOUR));
    return tn(hours, "Resets in {count} hour", "Resets in {count} hours");
  }
  if (left < 7 * DAY) {
    return tn(
      Math.round(left / DAY),
      "Resets in {count} day",
      "Resets in {count} days",
    );
  }
  const date = formatDate(at, { month: "long", day: "numeric", timeZone: "UTC" });
  return t("Resets on {date}", { date });
}

/** When cloud compile resets; a server without periods starts again at midnight UTC. */
function compileNote(
  compile: AccountUsage["compile"],
  translator: MenuTranslator,
): string {
  if ((compile.period === "month" || compile.period === "week") && compile.resetsAt) {
    return resetNote(compile.resetsAt, translator);
  }
  const { t } = translator;
  return t("More from midnight UTC");
}

/**
 * Storage against the plan, the share of this period's cloud compile and of this month's
 * assistant used, and the active review links. What is unlimited on the plan shows no row.
 */
export function UsageMeters({
  usage,
  translator = ACTIVE,
}: {
  usage: AccountUsage;
  translator?: MenuTranslator;
}) {
  const { t, tn } = translator;
  const { storage, compile, reviewLinks, assistant } = usage;
  return (
    <div className="account-menu-usage">
      <Meter
        label={t("Storage")}
        value={t("{used} of {limit}", {
          used: formatBytes(storage.usedBytes, translator),
          limit: formatBytes(storage.limitBytes, translator),
        })}
        share={storage.limitBytes > 0 ? storage.usedBytes / storage.limitBytes : 1}
      />
      {!compile.unlimited && (
        <Meter
          label={compileLabel(compile.period, translator)}
          value={t("{percent}% used", { percent: compile.usedPercent })}
          share={compile.usedPercent / 100}
          note={compileNote(compile, translator)}
        />
      )}
      {assistant?.credits ? (
        <>
          <Meter
            label={t("AI this month")}
            value={tn(
              assistant.credits.perMonth,
              "{left} of {count} credit left",
              "{left} of {count} credits left",
              { left: formatCredits(assistant.credits.monthLeft, translator) },
            )}
            share={
              assistant.credits.perMonth > 0
                ? 1 - assistant.credits.monthLeft / assistant.credits.perMonth
                : 1
            }
            note={
              assistant.resetsAt ? resetNote(assistant.resetsAt, translator) : undefined
            }
          />
          {assistant.credits.extra > 0 && (
            <Meter
              label={t("Extra credits")}
              value={t("{count} left", {
                count: formatCredits(assistant.credits.extra, translator),
              })}
            />
          )}
        </>
      ) : (
        assistant && (
          <Meter
            label={t("Assistant this month")}
            value={t("{percent}% used", { percent: assistant.usedPercent })}
            share={assistant.usedPercent / 100}
            note={t("More from the first of the month")}
          />
        )
      )}
      {reviewLinks.limit !== null && (
        <p className="account-menu-note">
          {tn(
            reviewLinks.limit,
            "{active} of {count} active review link",
            "{active} of {count} active review links",
            { active: reviewLinks.count },
          )}
        </p>
      )}
    </div>
  );
}

interface CardBodyProps {
  account: MenuAccount | null;
  plan: string | null;
  accountProblem?: string | null;
  usage: AccountUsage | null;
  note?: string;
  actions: MenuAction[];
  busy: boolean;
  problem: string | null;
  run: (work: () => Promise<void> | void) => Promise<void>;
  upgrade: "plus" | "pro" | null;
  onUpgrade: () => void;
  /** Opens the account page to buy extra AI credits; no row without it. */
  onBuyCredits?: () => void;
  sellsInApp?: boolean;
  onManage: () => void;
  onSignOut: () => Promise<void> | void;
  /** Opens Contact support; there is no row without it (outside a SupportProvider). */
  onSupport?: () => void;
  external: boolean;
  translator: MenuTranslator;
  /** "menuitem" in the avatar menu; plain buttons in the settings. */
  itemRole?: "menuitem";
  /** Opens the account page to add or change the photo; the settings card only. */
  onChangePhoto?: () => void;
}

/** Who is signed in, the plan, its usage, the app's rows, Upgrade, the account page, Sign out. */
function CardBody({
  account,
  plan,
  accountProblem,
  usage,
  note,
  actions,
  busy,
  problem,
  run,
  upgrade,
  onUpgrade,
  onBuyCredits,
  sellsInApp,
  onManage,
  onSignOut,
  onSupport,
  external,
  translator,
  itemRole,
  onChangePhoto,
}: CardBodyProps) {
  const { t } = translator;
  // Extra credits come with Plus and Pro, where the server sells them.
  const buyCredits =
    onBuyCredits && usage?.creditsForSale && (plan === "plus" || plan === "pro")
      ? onBuyCredits
      : null;
  return (
    <>
      <div className="account-menu-who">
        <Avatar name={account?.name} photo={account?.photo} size="md" />
        <div className="account-menu-grow">
          <p className="account-menu-name account-menu-truncate">
            {account?.name ?? t("Signed in")}
          </p>
          {account && (
            <p className="account-menu-email account-menu-truncate">{account.email}</p>
          )}
          {account && onChangePhoto && (
            <button
              type="button"
              className="account-menu-photo-link"
              onClick={onChangePhoto}
            >
              {account.photo ? t("Change photo") : t("Add a photo")}
              {external && <ExternalIcon />}
            </button>
          )}
        </div>
        {plan && (
          <span className="account-menu-plan">{planName(plan, translator)}</span>
        )}
      </div>
      {accountProblem && <p className="account-menu-hint">{accountProblem}</p>}
      {usage && (
        <>
          <div className="account-menu-sep" data-first="" />
          <UsageMeters usage={usage} translator={translator} />
        </>
      )}
      {(note || actions.length > 0) && (
        <>
          <div className="account-menu-sep" />
          {note && <p className="account-menu-hint">{note}</p>}
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role={itemRole}
              className="account-menu-item"
              disabled={busy}
              onClick={() => void run(action.run)}
            >
              {action.icon}
              <span className="account-menu-grow">{action.label}</span>
            </button>
          ))}
        </>
      )}
      {problem && (
        <p className="account-menu-problem" role="alert">
          {problem}
        </p>
      )}
      {(upgrade || buyCredits) && <div className="account-menu-sep" />}
      {buyCredits && (
        <button
          type="button"
          role={itemRole}
          className="account-menu-item"
          onClick={buyCredits}
        >
          <CreditsIcon />
          <span className="account-menu-grow">{t("Buy credits")}</span>
          {external && !sellsInApp && <ExternalIcon />}
        </button>
      )}
      {upgrade && (
        <>
          <button
            type="button"
            role={itemRole}
            className="account-menu-item"
            onClick={onUpgrade}
          >
            <UpgradeIcon />
            <span className="account-menu-grow">
              {upgrade === "plus" ? t("Upgrade to Plus") : t("Upgrade to Pro")}
            </span>
          </button>
        </>
      )}
      <div className="account-menu-sep" />
      <button
        type="button"
        role={itemRole}
        className="account-menu-item"
        onClick={onManage}
      >
        <UserIcon />
        <span className="account-menu-grow">{t("Manage account")}</span>
        {external && <ExternalIcon />}
      </button>
      {onSupport && (
        <button
          type="button"
          role={itemRole}
          className="account-menu-item"
          onClick={onSupport}
        >
          <SupportIcon />
          <span className="account-menu-grow">{t("Contact support…")}</span>
        </button>
      )}
      <button
        type="button"
        role={itemRole}
        className="account-menu-item"
        disabled={busy}
        onClick={() => void run(onSignOut)}
      >
        <SignOutIcon />
        <span className="account-menu-grow">{t("Sign out")}</span>
      </button>
    </>
  );
}

/**
 * The signed-in account at the end of the header, the same in every app and on the Scholarkit
 * home page: the avatar opens who is signed in, the plan with its usage, the app's own rows
 * (syncing the open project in the desktop apps), Upgrade, the account page and Sign out.
 * The colors are the page's own tokens, so each app shows it in its own color.
 */
export function AccountMenu({
  account,
  plan,
  loadUsage,
  problem: accountProblem,
  note,
  actions = [],
  onManage,
  external = false,
  onUpgrade,
  sellsInApp = false,
  openLink,
  upgradeDialog = true,
  onSignOut,
  place = "header",
  translator = ACTIVE,
}: AccountMenuProps) {
  const { t } = translator;
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState<AccountUsage | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [offer, setOffer] = useState<"plus" | "pro" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const contactSupport = useContactSupport();

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  // Fresh numbers each time the menu opens. The last ones stay while they come in.
  useEffect(() => {
    if (!open || !loadUsage) return;
    let live = true;
    loadUsage()
      .then((next) => {
        if (live) setUsage(next);
      })
      .catch(() => {
        // The menu works without the meters; they come back with the next open.
      });
    return () => {
      live = false;
    };
  }, [open, loadUsage]);

  const shownPlan = usage?.plan ?? plan ?? null;
  const upgrade = onUpgrade ? upgradeFrom(shownPlan) : null;

  /** Runs a row's work. The menu closes when it worked, and says why when it didn't. */
  const run = async (work: () => Promise<void> | void) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      setOpen(false);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const items = () =>
    [
      ...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
    ].filter((item) => !item.hasAttribute("disabled"));

  const onKeyDown = (event: React.KeyboardEvent) => {
    // The upgrade dialog handles its own keys.
    if (offer) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const list = items();
    if (!list.length) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    list[(at + step + list.length) % list.length]?.focus();
  };

  const row = place === "row";
  const title = account
    ? `${account.name} (${account.email})`
    : t("Scholarkit account");

  const menu = (
    <div ref={root} className="account-menu" data-place={place} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={row ? undefined : t("Scholarkit account")}
        title={title}
        onClick={() => {
          setProblem(null);
          setOpen(!open);
        }}
        className={row ? "account-menu-row" : "account-menu-trigger"}
      >
        <Avatar name={account?.name} photo={account?.photo} size={row ? "xs" : "sm"} />
        {row && (
          <span className="account-menu-grow account-menu-truncate">
            {account?.name ?? t("Scholarkit account")}
          </span>
        )}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t("Scholarkit account")}
          className="account-menu-card"
        >
          <CardBody
            account={account}
            plan={shownPlan}
            accountProblem={accountProblem}
            usage={usage}
            note={note}
            actions={actions}
            busy={busy}
            problem={problem}
            run={run}
            upgrade={upgrade}
            onUpgrade={() => {
              if (upgradeDialog) setOffer(upgrade);
              else onUpgrade?.(planPath());
              setOpen(false);
            }}
            onBuyCredits={
              onUpgrade
                ? () => {
                    onUpgrade(CREDITS_PATH);
                    setOpen(false);
                  }
                : undefined
            }
            sellsInApp={sellsInApp}
            onManage={() => {
              onManage();
              setOpen(false);
            }}
            onSignOut={onSignOut}
            onSupport={
              contactSupport
                ? () => {
                    setOpen(false);
                    contactSupport();
                  }
                : undefined
            }
            external={external}
            translator={translator}
            itemRole="menuitem"
          />
        </div>
      )}
      {offer && (
        <UpgradeDialog
          plan={offer}
          openLink={openLink}
          translator={translator}
          onClose={() => setOffer(null)}
          onChoose={(choice) => {
            setOffer(null);
            onUpgrade?.(planPath(choice));
          }}
        />
      )}
    </div>
  );
  // In a header the bell sits before the avatar: the account's notifications, in every app.
  return row ? (
    menu
  ) : (
    <div className="account-menu-end">
      <NotificationBell translator={translator} />
      {menu}
    </div>
  );
}

export type AccountCardProps = Omit<AccountMenuProps, "place">;

/**
 * The avatar menu's card, laid out in a page: the Account section of the settings in every
 * app. The usage is fetched when it shows.
 */
export function AccountCard({
  account,
  plan,
  loadUsage,
  problem: accountProblem,
  note,
  actions = [],
  onManage,
  external = false,
  onUpgrade,
  sellsInApp = false,
  openLink,
  upgradeDialog = true,
  onSignOut,
  translator = ACTIVE,
}: AccountCardProps) {
  const [usage, setUsage] = useState<AccountUsage | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [offer, setOffer] = useState<"plus" | "pro" | null>(null);

  useEffect(() => {
    if (!loadUsage) return;
    let live = true;
    loadUsage()
      .then((next) => {
        if (live) setUsage(next);
      })
      .catch(() => {
        // The card works without the meters.
      });
    return () => {
      live = false;
    };
  }, [loadUsage]);

  const shownPlan = usage?.plan ?? plan ?? null;
  const upgrade = onUpgrade ? upgradeFrom(shownPlan) : null;
  const run = async (work: () => Promise<void> | void) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="account-menu" data-place="settings">
      <CardBody
        account={account}
        plan={shownPlan}
        accountProblem={accountProblem}
        usage={usage}
        note={note}
        actions={actions}
        busy={busy}
        problem={problem}
        run={run}
        upgrade={upgrade}
        onUpgrade={() => (upgradeDialog ? setOffer(upgrade) : onUpgrade?.(planPath()))}
        onBuyCredits={
          onUpgrade && !sellsInApp ? () => onUpgrade(CREDITS_PATH) : undefined
        }
        onManage={onManage}
        onChangePhoto={onManage}
        onSignOut={onSignOut}
        external={external}
        translator={translator}
      />
      {offer && (
        <UpgradeDialog
          plan={offer}
          openLink={openLink}
          translator={translator}
          onClose={() => setOffer(null)}
          onChoose={(choice) => {
            setOffer(null);
            onUpgrade?.(planPath(choice));
          }}
        />
      )}
    </div>
  );
}
