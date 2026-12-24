import { useState } from "react";
import { Flag, Pause, Play } from "lucide-react";
import { t, tn } from "@scholarkit/i18n";
import { clockOf, type RecorderStatus } from "@/lib/recorder";

/** How many bars the waveform shows: the latest levels, the oldest on the left. */
export const WAVE_BARS = 46;

/**
 * A recording that runs: the timer, the sound as it comes in, Pause, Stop and Mark, and the
 * marks so far, each of which can get a few words.
 */
export function PhoneRecording({
  status,
  levels,
  onPause,
  onResume,
  onStop,
  onMark,
  onLabel,
  stopping,
}: {
  status: RecorderStatus;
  /** The latest levels, 0 to 1, oldest first. */
  levels: number[];
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onMark: () => void;
  onLabel: (index: number, label: string) => void;
  /** Stop was tapped and the last part is being finished. */
  stopping: boolean;
}) {
  const paused = status.state === "paused";
  const marks = status.marks ?? [];
  const bars = [
    ...Array<number>(Math.max(0, WAVE_BARS - levels.length)).fill(0),
    ...levels,
  ];
  return (
    <div className="phone-scroll rapport-recording phone-appear">
      <p className="rapport-live" data-paused={paused || undefined} role="status">
        <i aria-hidden />
        {paused
          ? status.pausedBy === "interruption"
            ? t("Paused for a call")
            : t("Paused")
          : t("Recording")}
      </p>
      {status.name && <p className="rapport-recording-name">{status.name}</p>}
      <p className="rapport-timer" aria-label={t("Recorded so far")}>
        {clockOf(status.seconds ?? 0)}
      </p>
      {(status.part ?? 1) > 1 && (
        <p className="rapport-recording-part">
          {t("Part {part}: each part is up to 3 hours", { part: status.part ?? 1 })}
        </p>
      )}
      <div className="rapport-wave" aria-hidden>
        {bars.map((level, index) => (
          <span
            key={index}
            style={{ height: `${Math.round(6 + level * 84)}px` }}
            data-old={index < WAVE_BARS - 12 || undefined}
          />
        ))}
      </div>
      <div className="rapport-controls">
        <button
          type="button"
          className="rapport-control"
          onClick={paused ? onResume : onPause}
          disabled={stopping}
        >
          <span className="rapport-control-round">
            {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          </span>
          {paused ? t("Resume") : t("Pause")}
        </button>
        <button
          type="button"
          className="rapport-control"
          onClick={onStop}
          disabled={stopping}
        >
          <span className="rapport-control-stop">
            <b aria-hidden />
          </span>
          {stopping ? t("Stopping…") : t("Stop")}
        </button>
        <button
          type="button"
          className="rapport-control"
          onClick={onMark}
          disabled={stopping}
        >
          <span className="rapport-control-round" data-tint>
            <Flag aria-hidden />
          </span>
          {t("Mark")}
        </button>
      </div>
      {marks.length > 0 && (
        <section className="rapport-marks">
          <h2 className="phone-section">
            {tn(marks.length, "{count} mark", "{count} marks")}
          </h2>
          <ul>
            {marks.map((mark, index) => (
              <MarkRow
                key={`${index}-${mark.seconds}`}
                at={mark.seconds}
                label={mark.label ?? ""}
                onLabel={(label) => onLabel(index, label)}
              />
            ))}
          </ul>
          <p className="phone-fine">
            {t(
              "Marks show as highlights in the transcript, to find these moments again.",
            )}
          </p>
        </section>
      )}
    </div>
  );
}

function MarkRow({
  at,
  label,
  onLabel,
}: {
  at: number;
  label: string;
  onLabel: (label: string) => void;
}) {
  const [text, setText] = useState(label);
  return (
    <li className="rapport-mark">
      <span className="rapport-mark-at">{clockOf(at)}</span>
      <input
        value={text}
        placeholder={t("Mark")}
        aria-label={t("What happens at {at}", { at: clockOf(at) })}
        enterKeyHint="done"
        maxLength={120}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => text !== label && onLabel(text)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </li>
  );
}
