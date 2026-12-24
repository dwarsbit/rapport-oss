import { useState, type ReactNode } from "react";
import { t } from "@scholarkit/i18n";

/**
 * The first screen of a phone app while signed out: the app's icon, name and what it is for,
 * then Sign in and Create a free account. Both open the system's secure browser sheet, where
 * the account's page signs in; the app waits until the sheet hands the sign-in back.
 */
export function SignInScreen({
  icon,
  name,
  tagline,
  accountLine,
  notice,
  signIn,
  cancel,
}: {
  icon: ReactNode;
  /** The app's name, which no language translates. */
  name: string;
  tagline: string;
  /** Under the buttons, such as "One Scholarkit account for Waypoint, Binder and Cursive." */
  accountLine: string;
  /** Why this screen shows again, such as a sign-in that ended. */
  notice?: string | null;
  /** Opens the browser sheet; resolves once signed in, rejects with why not. */
  signIn: (create: boolean) => Promise<void>;
  /** Stops waiting for the browser. */
  cancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const go = async (create: boolean) => {
    setBusy(true);
    setProblem(null);
    try {
      await signIn(create);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="phone-signin">
      <div className="phone-signin-middle">
        <span className="phone-signin-icon">{icon}</span>
        <h1>{name}</h1>
        <p>{tagline}</p>
      </div>
      {notice && !problem && (
        <p className="phone-signin-notice" role="status">
          {notice}
        </p>
      )}
      {problem && (
        <p className="phone-problem" role="alert">
          {problem}
        </p>
      )}
      <button
        type="button"
        className="phone-button phone-primary"
        disabled={busy}
        onClick={() => void go(false)}
      >
        {busy ? t("Waiting for the browser…") : t("Sign in")}
      </button>
      <button
        type="button"
        className="phone-button"
        disabled={busy}
        onClick={() => void go(true)}
      >
        {t("Create a free account")}
      </button>
      {busy && (
        <button type="button" className="phone-link" onClick={cancel}>
          {t("Cancel")}
        </button>
      )}
      <p className="phone-fine">
        {accountLine}
        <br />
        {t("Sign-in opens in a secure browser window.")}
      </p>
    </main>
  );
}
