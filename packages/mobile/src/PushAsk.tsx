import { t } from "@scholarkit/i18n";
import { Sheet } from "./Sheet";

/**
 * Before the phone's own question: what the app's notifications are, so "Allow" is an informed
 * choice. Shown once, the first time reminders are set; Settings turns them on later.
 */
export function PushAskSheet({
  app,
  kinds,
  title,
  text,
  onAllow,
  onClose,
}: {
  app: string;
  /** In place of the question about reminders, for an app whose notifications are others. */
  title?: string;
  text?: string;
  /** What the notifications tell, each with its plan badge if it needs one. */
  kinds: Array<{ label: string; badge?: string }>;
  onAllow: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title ?? t("Get reminders on this phone")} onClose={onClose}>
      <p className="phone-sheet-sub">
        {text ??
          t(
            "{app} tells you before things are due, also while it's closed. You choose which in Settings.",
            { app },
          )}
      </p>
      <ol className="phone-ask-list">
        {kinds.map((kind) => (
          <li key={kind.label}>
            <span>{kind.label}</span>
            {kind.badge && <span className="phone-ask-badge">{kind.badge}</span>}
          </li>
        ))}
      </ol>
      <button type="button" className="phone-button phone-primary" onClick={onAllow}>
        {t("Turn on notifications")}
      </button>
      <button type="button" className="phone-button" onClick={onClose}>
        {t("Not now")}
      </button>
      <p className="phone-ask-foot">
        {t("Your phone asks next. You can change this any time in Settings.")}
      </p>
    </Sheet>
  );
}
