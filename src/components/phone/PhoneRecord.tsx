import { ChevronDown, FolderOpen, Lock, Mic, MoonStar, Users } from "lucide-react";
import { t } from "@scholarkit/i18n";

/**
 * The Record tab: one tap starts a recording, and the details wait until after. Above the button,
 * the binder it goes to; below it, what keeps a recording from being cut off.
 */
export function PhoneRecord({
  binder,
  onPickBinder,
  onRecord,
  room,
  onImport,
  importing,
}: {
  /** The name of the binder the recording goes to. */
  binder: string;
  onPickBinder: () => void;
  /** Starts recording; undefined while it can't. */
  onRecord?: () => void;
  /** What this phone has room for, such as "Room for 31 hours on this phone". */
  room?: string;
  /** Takes a recording from the phone's Files, to send as one made here. */
  onImport?: (file: File) => void;
  /** How far bringing a file in got, 0 to 1, while it does. */
  importing?: number;
}) {
  return (
    <div className="phone-scroll rapport-record phone-appear">
      <p className="phone-sub">{t("An interview, a focus group or a lecture")}</p>
      <div className="rapport-record-goes">
        <button type="button" className="rapport-pill" onClick={onPickBinder}>
          <span className="rapport-pill-key">{t("Goes to")}</span>
          <span>{binder}</span>
          <ChevronDown aria-hidden />
        </button>
      </div>
      <button
        type="button"
        className="rapport-record-button"
        disabled={!onRecord}
        onClick={onRecord}
        aria-label={t("Record")}
      >
        <Mic aria-hidden />
      </button>
      <p className="rapport-record-tap">{t("Tap to record")}</p>
      <p className="rapport-record-room">
        {room ? t("{room} · up to 3 hours each", { room }) : t("Up to 3 hours each")}
      </p>
      {onImport && (
        <label className="rapport-import">
          <FolderOpen aria-hidden />
          <span>
            {importing === undefined
              ? t("Send a recording from Files")
              : t("Bringing it in… {percent}%", {
                  percent: Math.round(importing * 100),
                })}
          </span>
          <input
            type="file"
            accept="audio/*,video/*,.m4a,.mp3,.wav,.aac,.mp4,.mov"
            className="sr-only"
            disabled={importing !== undefined}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onImport(file);
            }}
          />
        </label>
      )}
      <ul className="rapport-tips">
        <li>
          <Lock aria-hidden />
          <span>
            {t("Recording goes on when the screen locks or you open another app.")}
          </span>
        </li>
        <li>
          <MoonStar aria-hidden />
          <span>{t("Turn on Do Not Disturb, so calls and alarms don't cut in.")}</span>
        </li>
        <li>
          <Users aria-hidden />
          <span>
            {t("Lay the phone between you, screen down, about an arm's length away.")}
          </span>
        </li>
      </ul>
    </div>
  );
}
