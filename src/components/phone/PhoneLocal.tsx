import { useState } from "react";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import { t } from "@scholarkit/i18n";
import { ActionButton, Sheet } from "@scholarkit/mobile";
import { lengthOf } from "@/lib/format";
import { whenLabel } from "@/lib/phone";
import { clockOf, type PhoneRecording } from "@/lib/recorder";
import { WaveIcon } from "../Mark";

/** What a recording on the phone waits for, under its name. */
function localStatus(
  recording: PhoneRecording,
  note?: string,
  others?: boolean,
): string {
  if (others) return t("Recorded with another account");
  if (note) return note;
  if (recording.state === "interrupted")
    return t("Stopped when the app closed. Everything up to {at} is kept.", {
      at: clockOf(recording.seconds),
    });
  return t("Not sent yet");
}

/** The dot before its status: red when it needs a look, the tint while it is on its way. */
const dotOf = (recording: PhoneRecording, note?: string, refused?: boolean) =>
  refused
    ? "rapport-dot-failed"
    : note
      ? "rapport-dot-sending"
      : recording.state === "interrupted"
        ? "rapport-dot-recorded"
        : "rapport-dot-waiting";

/** A recording kept on this phone, in the Recordings tab's first group. */
export function LocalRow({
  recording,
  binder,
  note,
  progress,
  refused,
  others,
  onOpen,
}: {
  recording: PhoneRecording;
  /** The binder it goes to, once chosen. */
  binder?: string;
  /** What happens to it now, such as "Sending, 64%". */
  note?: string;
  /** How far sending got, 0 to 1. */
  progress?: number;
  /** The server refused it or couldn't transcribe it: it waits to be sent again. */
  refused?: boolean;
  /** Another account made it: it waits until this account sends it as its own. */
  others?: boolean;
  onOpen: () => void;
}) {
  const line = [
    whenLabel(new Date(recording.started)),
    lengthOf(recording.seconds),
    binder,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <button type="button" className="phone-item" onClick={onOpen}>
      <span className="phone-kind" aria-hidden>
        <WaveIcon className="size-[18px]" />
      </span>
      <span className="phone-item-text">
        <span className="phone-item-title">{recording.name}</span>
        <span className="phone-item-meta">
          <span>{line}</span>
        </span>
        <span className="rapport-local-status" data-state={recording.state}>
          <span
            className={`phone-dot ${others ? "rapport-dot-waiting" : dotOf(recording, note, refused)}`}
            aria-hidden
          />
          <span>{localStatus(recording, note, others)}</span>
        </span>
        {progress !== undefined && (
          <span className="rapport-progress" aria-hidden>
            <i style={{ width: `${Math.round(progress * 100)}%` }} />
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * What to do with a recording that another account made on this phone: send it with the account
 * signed in now, or delete it. Deleting asks once more, as the phone may have the only copy.
 */
export function OthersSheet({
  recording,
  onSend,
  onDelete,
  onClose,
}: {
  recording: PhoneRecording;
  onSend: () => void;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await onDelete();
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };
  return (
    <Sheet title={recording.name} onClose={onClose}>
      <p className="phone-sheet-sub">
        {deleting
          ? t(
              "Delete this recording from this phone? If it wasn't transcribed yet, this is the only copy.",
            )
          : t(
              "Recorded while another account was signed in on this phone, so it wasn't sent. Send it with your account, or delete it. It stays here until you choose.",
            )}
      </p>
      {problem && (
        <p className="phone-problem" role="alert">
          {problem}
        </p>
      )}
      {deleting ? (
        <>
          <ActionButton
            className="phone-button phone-danger"
            state={busy ? "busy" : "idle"}
            busyLabel={t("Deleting…")}
            onClick={() => void remove()}
          >
            {t("Delete recording")}
          </ActionButton>
          <button
            type="button"
            className="phone-button"
            onClick={() => setDeleting(false)}
          >
            {t("Keep recording")}
          </button>
        </>
      ) : (
        <>
          <button type="button" className="phone-button phone-primary" onClick={onSend}>
            {t("Send here")}
          </button>
          <button
            type="button"
            className="phone-button"
            onClick={() => setDeleting(true)}
          >
            {t("Delete")}
          </button>
        </>
      )}
    </Sheet>
  );
}
