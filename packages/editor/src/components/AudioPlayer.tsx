import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { t } from "@scholarkit/i18n";
import { cn } from "../lib/cn";

/** What a player does when asked from outside it: a time in a transcript plays from there. */
export interface PlayerControls {
  /** Plays from `seconds` on. */
  playFrom(seconds: number): void;
}

const SPEEDS = [1, 1.25, 1.5, 2, 0.75] as const;

/** `m:ss`, or `h:mm:ss` from an hour on, as a transcript writes its times. */
export function clockOf(seconds: number): string {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, "0");
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${s}`
    : `${String(m).padStart(2, "0")}:${s}`;
}

/**
 * A recording to listen to, above its transcript: play and pause, the time, a bar to go to any
 * point, back five seconds and the speed. `controls` lets a time in the transcript play from
 * there; `onTime` tells where the recording is while it plays.
 */
export function AudioPlayer({
  src,
  ref,
  onTime,
  className,
}: {
  /** The recording's address; null while it is found. */
  src: string | null;
  ref?: React.Ref<PlayerControls>;
  onTime?: (seconds: number) => void;
  className?: string;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [broken, setBroken] = useState(false);
  const told = useRef(onTime);
  useEffect(() => {
    told.current = onTime;
  });

  useImperativeHandle(
    ref,
    () => ({
      playFrom(seconds: number) {
        const element = audio.current;
        if (!element) return;
        element.currentTime = Math.max(0, seconds);
        setTime(element.currentTime);
        void element.play().catch(() => {});
      },
    }),
    [],
  );

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed;
  }, [speed]);

  const go = (seconds: number) => {
    const element = audio.current;
    if (!element) return;
    element.currentTime = Math.min(Math.max(0, seconds), length || seconds);
    setTime(element.currentTime);
  };

  const toggle = () => {
    const element = audio.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => {});
    else element.pause();
  };

  return (
    <div
      className={cn(
        "flex h-12 items-center gap-3 rounded-lg border bg-card px-2.5 text-[13px]",
        className,
      )}
    >
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onLoadedMetadata={(event) => {
            setBroken(false);
            setLength(event.currentTarget.duration);
            event.currentTarget.playbackRate = speed;
          }}
          onDurationChange={(event) => setLength(event.currentTarget.duration)}
          onTimeUpdate={(event) => {
            setTime(event.currentTarget.currentTime);
            told.current?.(event.currentTarget.currentTime);
          }}
          onError={() => setBroken(true)}
        />
      )}
      <button
        type="button"
        aria-label={playing ? t("Pause") : t("Play")}
        title={playing ? t("Pause") : t("Play")}
        disabled={!src || broken}
        onClick={toggle}
        className="grid size-8 flex-none place-items-center rounded-full bg-primary-fill text-primary-foreground hover:bg-primary-fill/85 disabled:opacity-40"
      >
        {playing ? (
          <Pause className="size-3.5" fill="currentColor" aria-hidden />
        ) : (
          <Play className="ml-0.5 size-3.5" fill="currentColor" aria-hidden />
        )}
      </button>
      {broken ? (
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {t("This recording can't be played here.")}
        </span>
      ) : (
        <>
          <span className="flex-none text-muted-foreground tabular-nums">
            {clockOf(time)} / {length ? clockOf(length) : "--:--"}
          </span>
          <input
            type="range"
            className="h-1 min-w-0 flex-1 cursor-pointer accent-primary disabled:cursor-default"
            aria-label={t("Where in the recording")}
            min={0}
            max={length || 0}
            step={1}
            value={Math.min(time, length || 0)}
            disabled={!length}
            onChange={(event) => go(Number(event.target.value))}
          />
        </>
      )}
      <button
        type="button"
        aria-label={t("Back 5 seconds")}
        title={t("Back 5 seconds")}
        disabled={!length}
        onClick={() => go(time - 5)}
        className="inline-flex h-7 flex-none items-center gap-1 rounded-md px-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
      >
        <RotateCcw className="size-3.5" aria-hidden />5 s
      </button>
      <button
        type="button"
        aria-label={t("Speed")}
        title={t("Speed")}
        disabled={!src || broken}
        onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)}
        className="h-7 w-11 flex-none rounded-md border bg-background text-xs font-medium tabular-nums hover:bg-muted disabled:opacity-40"
      >
        {speed}×
      </button>
    </div>
  );
}
