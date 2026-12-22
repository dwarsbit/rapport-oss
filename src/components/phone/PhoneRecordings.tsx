import type { ReactNode } from "react";
import { t } from "@scholarkit/i18n";
import { WaveIcon } from "../Mark";
import {
  newestFirst,
  phoneStatus,
  recordingLine,
  statusLabel,
  type PhoneStatus,
} from "@/lib/phone";
import type { Recording } from "@/lib/server";

/** The dot before a status, in the colors of the web app's list. */
const DOT: Record<PhoneStatus, string> = {
  transcribing: "rapport-dot-transcribing",
  "to-check": "rapport-dot-check",
  checked: "rapport-dot-checked",
  failed: "rapport-dot-failed",
};

/**
 * The Recordings tab: what waits on this phone first (recorded, not sent yet, or sending), then
 * the account's recordings, newest first.
 */
export function PhoneRecordings({
  recordings,
  onPhone,
  problem,
  onOpen,
}: {
  /** The account's recordings; null while they load. */
  recordings: Recording[] | null;
  /** The rows of the recordings kept on this phone, if any. */
  onPhone?: ReactNode;
  problem: string | null;
  onOpen: (recording: Recording) => void;
}) {
  return (
    <div className="phone-scroll">
      {problem && (
        <p className="phone-problem mx-5 mt-3" role="alert">
          {problem}
        </p>
      )}
      {onPhone && (
        <>
          <h2 className="phone-group-title">{t("On this phone")}</h2>
          <div className="phone-card">{onPhone}</div>
        </>
      )}
      {recordings === null ? (
        !problem && <p className="phone-empty">{t("Opening your recordings…")}</p>
      ) : recordings.length === 0 ? (
        !onPhone && (
          <p className="phone-empty">
            {t("Your recordings show here once you send them for transcription.")}
          </p>
        )
      ) : (
        <>
          <h2 className="phone-group-title">{t("In your account")}</h2>
          <div className="phone-card">
            {newestFirst(recordings).map((recording) => (
              <RecordingRow
                key={recording.id}
                recording={recording}
                onOpen={() => onOpen(recording)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function RecordingRow({
  recording,
  onOpen,
}: {
  recording: Recording;
  onOpen: () => void;
}) {
  const status = phoneStatus(recording);
  return (
    <button type="button" className="phone-item" onClick={onOpen}>
      <span className="phone-kind" aria-hidden>
        <WaveIcon className="size-[18px]" />
      </span>
      <span className="phone-item-text">
        <span className="phone-item-title">{recording.name}</span>
        <span className="phone-item-meta">
          <span>{recordingLine(recording)}</span>
        </span>
        <span className="phone-item-meta">
          <span className={`phone-dot ${DOT[status]}`} aria-hidden />
          <span>{statusLabel(status)}</span>
        </span>
      </span>
    </button>
  );
}
