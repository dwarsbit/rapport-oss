import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check as CheckIcon,
  ChevronDown,
  Download,
  ExternalLink,
  UserRound,
} from "lucide-react";
import { currentLanguage, t } from "@scholarkit/i18n";
import { BUTTON, messageOf } from "@scholarkit/editor/components/Dialog";
import { cn } from "@scholarkit/editor/lib/cn";
import { projectPage } from "@scholarkit/account-menu/addresses";
import { server, type Recording } from "@/lib/server";
import { propertyOf, useBinderPage } from "@/lib/binder-doc";
import {
  AudioPlayer,
  type PlayerControls,
} from "@scholarkit/editor/components/AudioPlayer";
import { languageName, lengthOf } from "@/lib/format";
import { marksIn, type MarkedMoment } from "@/lib/phone";
import {
  asSrt,
  asText,
  asVtt,
  clock,
  readTranscript,
  speakersIn,
  withText,
  type Turn,
} from "@/lib/transcript";
import { asDocx } from "@/lib/docx";
import { Header } from "./Header";
import { TurnMarks } from "./TurnMarks";

/** The transcript next to an interview's item (apps/binder/docs/format.md). */
export const transcriptPathOf = (item: string) =>
  item.replace(/\.md$/i, "") + ".transcript.md";

/** How long typing rests before the change goes into the binder. */
const WRITE_AFTER_MS = 400;

/**
 * Checking a transcript: the speakers to rename and every turn to correct, each change in the
 * binder at once, then Mark as checked.
 */
export function Check({
  recording,
  menu,
  account,
  onChange,
}: {
  recording: Recording;
  menu: ReactNode;
  account: ReactNode;
  onChange: (recording: Recording) => void;
}) {
  const binderId = recording.binder?.id ?? "";
  // Renamed in Binder since, the item is found by the recording its transcript names.
  const page = useBinderPage(binderId, (binder) =>
    transcriptPathOf(
      binder.state === "open"
        ? binder.interviewOf(recording.id, recording.item ?? "")
        : (recording.item ?? ""),
    ),
  );
  const path = page.path;
  const itemPath = path.replace(/\.transcript\.md$/i, ".md");
  // A recording kept next to the interview plays above the transcript.
  const itemSource = page.state === "open" ? page.binder.read(itemPath) : null;
  // What was marked on the phone while recording.
  const marks = itemSource ? marksIn(itemSource) : new Map<number, MarkedMoment[]>();
  const recordingName = itemSource ? propertyOf(itemSource, "recording") : "";
  const recordingPath = recordingName
    ? `${itemPath.slice(0, itemPath.lastIndexOf("/") + 1)}${recordingName}`
    : null;
  const audio = recordingPath ? page.binder.asset(recordingPath) : null;
  const audioUrl = audio
    ? `/api/projects/${encodeURIComponent(binderId)}/assets/${audio.hash}`
    : null;
  const player = useRef<PlayerControls>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const transcript = page.source === null ? null : readTranscript(page.source);
  const turns = transcript?.turns ?? [];

  useEffect(() => {
    document.title = `${recording.name} · Rapport`;
    return () => {
      document.title = "Rapport";
    };
  }, [recording.name]);

  async function change(changes: Parameters<typeof server.change>[1]) {
    setBusy(true);
    setProblem(null);
    try {
      onChange(await server.change(recording.id, changes));
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  const detail = [
    lengthOf(recording.seconds),
    recording.language ? languageName(recording.language, currentLanguage()) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <Header menu={menu} title={recording.name} detail={detail} account={account}>
        {recording.binder && (
          <span className="hidden h-7 items-center gap-2 rounded-md border px-2.5 text-xs md:inline-flex">
            <span className="binder-dot" aria-hidden />
            {recording.binder.name}
          </span>
        )}
        <DownloadMenu
          name={recording.name}
          seconds={recording.seconds}
          source={page.source}
          turns={turns}
        />
        {recording.binder && (
          <a
            href={projectPage("binder", recording.binder.id)}
            target="_blank"
            rel="noopener"
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-primary-edge bg-primary-fill px-2.5 text-xs font-medium text-primary-foreground hover:bg-primary-fill/85"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            <span className="max-sm:sr-only">{t("Open in Binder")}</span>
          </a>
        )}
      </Header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[46rem] px-4 py-5 sm:px-6">
          {page.state === "failed" ? (
            <p role="alert" className="text-sm text-destructive">
              {page.problem}
            </p>
          ) : page.state === "opening" ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t("Opening the transcript…")}
            </p>
          ) : transcript === null ? (
            <p role="alert" className="text-sm text-muted-foreground">
              {t("This interview is no longer in its binder.")}
            </p>
          ) : (
            <>
              {audioUrl && (
                <div className="sticky top-0 z-10 -mx-1 mb-4 bg-card px-1 pt-1 pb-2">
                  <AudioPlayer
                    ref={player}
                    src={audioUrl}
                    onTime={(seconds) => setPlaying(Math.floor(seconds))}
                  />
                </div>
              )}
              <Speakers
                names={speakersIn(turns)}
                disabled={busy}
                saved={page.saved}
                onRename={(from, to) => change({ speakers: [{ from, to }] })}
              />
              <ol className="mt-3">
                {turns.map((turn, index) => (
                  <TurnRow
                    key={index}
                    turn={turn}
                    marks={turn.time === null ? [] : (marks.get(turn.time) ?? [])}
                    playing={
                      playing !== null &&
                      turn.time !== null &&
                      playing >= turn.time &&
                      (turns[index + 1]?.time == null ||
                        playing < turns[index + 1]!.time!)
                    }
                    onPlay={
                      audioUrl && turn.time !== null
                        ? (from = turn.time!) => player.current?.playFrom(from)
                        : undefined
                    }
                    onText={(text) => {
                      const current = page.binder.read(path);
                      if (current !== null)
                        page.binder.write(path, withText(current, index, text));
                    }}
                  />
                ))}
              </ol>
              <div className="mt-5 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3">
                <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                  {recording.status === "checked"
                    ? t("Checked. Later changes are saved in the binder too.")
                    : t("Every change is saved in the binder right away.")}
                </p>
                {recording.status === "checked" ? (
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-(--checked)">
                    <CheckIcon className="size-4" aria-hidden />
                    {t("Checked")}
                  </span>
                ) : (
                  <button
                    type="button"
                    className={cn(BUTTON, "inline-flex items-center gap-1.5")}
                    disabled={busy}
                    onClick={() => void change({ checked: true })}
                  >
                    <CheckIcon className="size-4" aria-hidden />
                    {t("Mark as checked")}
                  </button>
                )}
              </div>
            </>
          )}
          {problem && (
            <p role="alert" className="mt-3 text-xs text-destructive">
              {problem}
            </p>
          )}
        </div>
      </div>
    </>
  );
}

/** The speakers, each to rename where it shows; and whether the binder has every change. */
function Speakers({
  names,
  disabled,
  saved,
  onRename,
}: {
  names: string[];
  disabled: boolean;
  saved: boolean;
  onRename: (from: string, to: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const finish = async () => {
    const from = editing;
    const to = draft.trim();
    setEditing(null);
    if (from && to && to !== from) await onRename(from, to);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px]">
      {names.length > 0 && (
        <span className="text-muted-foreground">{t("Speakers")}</span>
      )}
      {names.map((name) =>
        editing === name ? (
          <input
            key={name}
            autoFocus
            aria-label={t("New name for {speaker}", { speaker: name })}
            className="h-7 w-36 rounded-md border border-ring bg-background px-2 text-[13px] outline-none"
            value={draft}
            maxLength={80}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => void finish()}
            onKeyDown={(event) => {
              if (event.key === "Enter") void finish();
              if (event.key === "Escape") setEditing(null);
            }}
          />
        ) : (
          <button
            key={name}
            type="button"
            disabled={disabled}
            title={t("Rename {speaker} everywhere in the transcript", {
              speaker: name,
            })}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 hover:bg-muted"
            onClick={() => {
              setEditing(name);
              setDraft(name);
            }}
          >
            <UserRound className="size-3.5 text-muted-foreground" aria-hidden />
            {name}
          </button>
        ),
      )}
      <span className="ml-auto text-xs text-muted-foreground" role="status">
        {saved ? t("Saved in the binder") : t("Saving…")}
      </span>
    </div>
  );
}

/** One turn: its time, its speaker, and its words to correct. */
function TurnRow({
  turn,
  marks,
  playing,
  onPlay,
  onText,
}: {
  turn: Turn;
  /** The moments marked while recording that fall in this turn. */
  marks: MarkedMoment[];
  /** The recording is at this turn now. */
  playing: boolean;
  /** Plays the recording from this turn's time, or from the seconds given. */
  onPlay?: (from?: number) => void;
  onText: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const field = useRef<HTMLTextAreaElement>(null);
  const shown = draft ?? turn.text;

  // Browsers without field-sizing: grow the field with its words.
  useEffect(() => {
    const element = field.current;
    if (!element || CSS.supports("field-sizing", "content")) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [shown]);

  const flush = (text: string) => {
    clearTimeout(timer.current);
    onText(text);
  };

  return (
    <li
      className={cn(
        "group grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 rounded-lg px-3 py-2.5 focus-within:bg-muted/70 hover:bg-muted/40",
        playing && "bg-tint-soft/60",
      )}
    >
      {onPlay && turn.time !== null ? (
        <button
          type="button"
          className="-mx-1 self-start rounded px-1 pt-0.5 text-left text-xs text-tint-foreground tabular-nums hover:bg-tint-soft"
          title={t("Listen from {time}", { time: clock(turn.time) })}
          onClick={() => onPlay()}
        >
          {clock(turn.time)}
        </button>
      ) : (
        <span className="pt-0.5 text-xs text-tint-foreground tabular-nums">
          {turn.time === null ? "" : clock(turn.time)}
        </span>
      )}
      <div className="min-w-0">
        {turn.speaker && (
          <p className="text-xs font-semibold text-muted-foreground group-focus-within:text-foreground">
            {turn.speaker}
          </p>
        )}
        {marks.length > 0 && (
          <div className="mt-1 mb-0.5 flex flex-wrap gap-1.5">
            <TurnMarks marks={marks} className="turn-mark" onPlay={onPlay} />
          </div>
        )}
        <textarea
          ref={field}
          rows={1}
          className="turn-text mt-0.5 text-[15px]"
          aria-label={
            turn.time === null
              ? t("Text")
              : t("What {speaker} says at {time}", {
                  speaker: turn.speaker || t("someone"),
                  time: clock(turn.time),
                })
          }
          value={shown}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => onText(text), WRITE_AFTER_MS);
          }}
          onBlur={() => {
            if (draft !== null) flush(draft);
            setDraft(null);
          }}
        />
      </div>
    </li>
  );
}

function save(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Download as Word, text, subtitles or the Markdown Binder keeps. */
function DownloadMenu({
  name,
  seconds,
  source,
  turns,
}: {
  name: string;
  /** How long the recording lasts: the last subtitle ends there at most. */
  seconds: number;
  source: string | null;
  turns: Turn[];
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const file = name.replace(/[\\/:*?"<>|]/g, "-");
  const choices: Array<[string, () => void]> = [
    [
      t("Word (.docx)"),
      () =>
        save(
          `${file}.docx`,
          asDocx(name, turns) as Uint8Array<ArrayBuffer>,
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
    ],
    [t("Text (.txt)"), () => save(`${file}.txt`, asText(turns), "text/plain")],
    [
      t("Subtitles (.vtt)"),
      () => save(`${file}.vtt`, asVtt(turns, seconds), "text/vtt"),
    ],
    [
      t("Subtitles (.srt)"),
      () => save(`${file}.srt`, asSrt(turns, seconds), "application/x-subrip"),
    ],
    [t("Markdown (.md)"), () => save(`${file}.md`, source ?? "", "text/markdown")],
  ];
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        disabled={source === null}
        aria-expanded={open}
        className="inline-flex h-7 items-center gap-1.5 rounded-md border bg-background px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
        onClick={() => setOpen((current) => !current)}
      >
        <Download className="size-3.5" aria-hidden />
        <span className="max-sm:sr-only">{t("Download")}</span>
        <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
      </button>
      {open && (
        <ul className="absolute right-0 z-20 mt-1 w-44 rounded-lg bg-popover p-1 text-[13px] shadow-(--pop-shadow)">
          {choices.map(([label, run]) => (
            <li key={label}>
              <button
                type="button"
                className="flex h-7 w-full items-center rounded-md px-2 text-left hover:bg-muted"
                onClick={() => {
                  setOpen(false);
                  run();
                }}
              >
                {label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
