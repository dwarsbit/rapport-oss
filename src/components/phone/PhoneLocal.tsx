import { t } from "@scholarkit/i18n";
import { lengthOf } from "@/lib/format";
import { whenLabel } from "@/lib/phone";
import { clockOf, type PhoneRecording } from "@/lib/recorder";
import { WaveIcon } from "../Mark";

/** What a recording on the phone waits for, under its name. */
function localStatus(recording: PhoneRecording, note?: string): string {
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
            className={`phone-dot ${dotOf(recording, note, refused)}`}
            aria-hidden
          />
          <span>{localStatus(recording, note)}</span>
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
