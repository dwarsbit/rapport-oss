import type { ReactNode } from "react";
import { t } from "@scholarkit/i18n";

/**
 * Shown instead of the app when the server no longer works with this version: what to do, and
 * a button to the app's page in the store.
 */
export function UpdateRequired({
  icon,
  name,
  openStore,
}: {
  icon: ReactNode;
  /** The app's name, which no language translates. */
  name: string;
  openStore: () => void;
}) {
  return (
    <main className="phone-signin">
      <div className="phone-signin-middle">
        <span className="phone-signin-icon">{icon}</span>
        <h1>{t("Update {app} to keep going", { app: name })}</h1>
        <p>
          {t(
            "This version no longer works with your account. The update is free, and everything you made stays as it is.",
          )}
        </p>
      </div>
      <button type="button" className="phone-button phone-primary" onClick={openStore}>
        {t("Update")}
      </button>
    </main>
  );
}
