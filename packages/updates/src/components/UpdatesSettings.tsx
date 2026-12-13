import { t } from "@scholarkit/i18n";
import { SettingsCard, SettingsRow, Switch } from "@scholarkit/settings";
import { statusText, useUpdates } from "../use-updates";
import type { Updater } from "../updates";
import { BUTTON } from "./UpdateCard";

/**
 * Updates in Settings, as a card of the shared settings dialog: the automatic check, the
 * installed version, what the last check found and Check now. Polemic builds the same rows with
 * its own buttons from useUpdates and statusText.
 */
export function UpdatesSettings({ updater, app }: { updater: Updater; app: string }) {
  const state = useUpdates(updater);
  const busy =
    state.phase === "checking" ||
    state.phase === "downloading" ||
    state.phase === "installing";

  return (
    <SettingsCard title={t("Updates")}>
      <SettingsRow
        label={t("Check for updates automatically")}
        description={t(
          "{app} checks when it starts and once a day, and downloads a new version in the background. It asks before it restarts.",
          { app },
        )}
        control={
          <Switch
            checked={state.auto}
            onChange={(on) => updater.setAuto(on)}
            label={t("Check for updates automatically")}
          />
        }
      />
      <SettingsRow
        label={`${app} ${state.current ?? ""}`}
        note={<span role="status">{statusText(state, app)}</span>}
        control={
          state.phase === "ready" ? (
            <button
              type="button"
              className={BUTTON}
              onClick={() => void updater.restart()}
            >
              {t("Restart now")}
            </button>
          ) : (
            <button
              type="button"
              className={BUTTON}
              disabled={busy}
              onClick={() => void updater.check({ manual: true })}
            >
              {t("Check now")}
            </button>
          )
        }
      />
    </SettingsCard>
  );
}
