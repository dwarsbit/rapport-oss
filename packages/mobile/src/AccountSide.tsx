import { useEffect, useState, type ReactNode } from "react";
import { Avatar, UpgradeProvider } from "@scholarkit/account-menu";
import type { Account } from "@scholarkit/editor/lib/account";
import { t } from "@scholarkit/i18n";
import { AiConsentSettings, AiConsentSheet, type AiUse } from "./AiConsent";
import { usePurchases, type PurchasesProps } from "./Purchases";
import type { PhoneStore } from "./store";

/** What an app's account side needs of its server and the phone. */
export interface AccountSideProps extends Omit<PurchasesProps, "store" | "onPlan"> {
  account: Account;
  /** The phone's store, loaded once. */
  loadStore: () => Promise<PhoneStore | null>;
  /** What the app sends to the assistant's model, for the question before it. */
  use: Exclude<AiUse, "recording">;
  /** A purchase gave this plan. */
  onPlan: (plan: string) => void;
  /** The app's own account menu: in the header, or as the card in the settings. */
  menu: (place: "header" | "settings", upgrade: (path: string) => void) => ReactNode;
  children: (side: { menu: ReactNode; settings: ReactNode }) => ReactNode;
}

/**
 * The account around a phone app's screens: its menu, the Account section of the settings, and
 * plans and AI credits, sold through the App Store or Google Play as the stores require. The
 * list of projects and an open project both have it.
 */
export function AccountSide({
  account,
  loadStore,
  use,
  menu,
  children,
  ...props
}: AccountSideProps) {
  const [store, setStore] = useState<PhoneStore | null>(null);
  useEffect(() => {
    let live = true;
    void loadStore().then((found) => live && setStore(found));
    return () => {
      live = false;
    };
  }, [loadStore]);
  const purchases = usePurchases({ ...props, store });
  return (
    <UpgradeProvider
      onUpgrade={purchases.open}
      openLink={props.openLink}
      plan={account.plan ?? null}
    >
      {children({
        menu: menu("header", purchases.open),
        settings: (
          <>
            {menu("settings", purchases.open)}
            {purchases.rows}
            <AiConsentSettings use={use} />
          </>
        ),
      })}
      {purchases.sheets}
      <AiConsentSheet use={use} openLink={props.openLink} />
    </UpgradeProvider>
  );
}

/** The avatar on the list of projects, which opens the account. */
export function AccountButton({
  account,
  onClick,
}: {
  account: Account;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="phone-avatar"
      aria-label={t("Scholarkit account")}
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <Avatar name={account.name} photo={account.image} size="md" />
    </button>
  );
}
