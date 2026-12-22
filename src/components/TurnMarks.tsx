import { Flag } from "lucide-react";
import { t } from "@scholarkit/i18n";
import type { MarkedMoment } from "@/lib/phone";
import { secondsOf } from "@/lib/transcript";

/**
 * The moments marked while recording that fall in a turn, each with its flag, its time and what
 * was typed with it. With the recording kept, one plays from that moment.
 */
export function TurnMarks({
  marks,
  className,
  onPlay,
}: {
  marks: MarkedMoment[];
  className: string;
  onPlay?: (seconds: number) => void;
}) {
  return marks.map((mark, index) => {
    const inside = (
      <>
        <Flag aria-hidden />
        {mark.at}
        {mark.label && <span>{mark.label}</span>}
      </>
    );
    return onPlay ? (
      <button
        key={index}
        type="button"
        className={className}
        title={t("Listen from {time}", { time: mark.at })}
        onClick={() => onPlay(secondsOf(mark.at))}
      >
        {inside}
      </button>
    ) : (
      <span
        key={index}
        className={className}
        title={t("Marked while recording, at {time}", { time: mark.at })}
      >
        {inside}
      </span>
    );
  });
}
