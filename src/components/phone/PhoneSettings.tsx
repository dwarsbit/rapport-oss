import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Segmented, Sheet } from "@scholarkit/mobile";
import { useContactSupport } from "@scholarkit/account-menu";
import { useTheme, type ThemeChoice } from "@scholarkit/settings";
import { t } from "@scholarkit/i18n";
import { theme } from "@/lib/theme";

/**
 * Settings on the phone: the account with its plan (bought in the App Store or Google Play
 * here), how recordings are sent and where they go, and the app's look.
 */
export function PhoneSettings({
  account,
  plan,
  defaultBinder,
  onPickBinder,
  recordings,
  recordingsNote,
  usage,
  version,
  onClose,
}: {
  /** The account card. */
  account: ReactNode;
  /** The plan's rows under it: Upgrade, Restore purchases, Delete account. */
  plan?: ReactNode;
  /** The name of the binder new recordings go to. */
  defaultBinder: string;
  onPickBinder: () => void;
  /** More rows for the Recordings section. */
  recordings?: ReactNode;
  /** A line under the Recordings section. */
  recordingsNote?: string;
  /** What this month's transcription has left: "9 h 12 min left". */
  usage?: string;
  /** The app's version, for support. */
  version: string;
  onClose: () => void;
}) {
  const mode = useTheme(theme);
  const contactSupport = useContactSupport();
  return (
    <Sheet title={t("Settings")} onClose={onClose}>
      <h3 className="phone-section">{t("Account")}</h3>
      <div className="rapport-phone-account">{account}</div>
      {plan && <div className="rapport-phone-plan">{plan}</div>}

      <h3 className="phone-section">{t("Recordings")}</h3>
      <ul className="phone-list">
        {usage && (
          <li>
            <div className="phone-row">
              <span className="flex-1">{t("Transcription this month")}</span>
              <span className="text-muted-foreground">{usage}</span>
            </div>
          </li>
        )}
        <li>
          <button type="button" className="phone-row" onClick={onPickBinder}>
            <span className="flex-1">{t("Default binder")}</span>
            <span className="text-muted-foreground">{defaultBinder}</span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </button>
        </li>
        {recordings}
      </ul>
      {recordingsNote && <p className="phone-fine mt-2 px-1">{recordingsNote}</p>}

      <h3 className="phone-section">{t("Appearance")}</h3>
      <Segmented<ThemeChoice>
        label={t("Appearance")}
        options={[
          { id: "system", label: t("System") },
          { id: "light", label: t("Light") },
          { id: "dark", label: t("Dark") },
        ]}
        chosen={mode}
        onChoose={theme.set}
      />

      {contactSupport && (
        <>
          <h3 className="phone-section">{t("Help")}</h3>
          <ul className="phone-list">
            <li>
              <button type="button" className="phone-row" onClick={contactSupport}>
                <span className="flex-1">{t("Contact support")}</span>
                <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
              </button>
            </li>
          </ul>
        </>
      )}
      <p className="phone-fine mt-4 text-center">
        {t("Rapport {version}", { version })}
      </p>
    </Sheet>
  );
}
