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
import { server, type Recording } from "@/lib/server";
import { interviewPage } from "@/lib/views";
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
  readTranscript,
  speakersIn,
  type Turn,
} from "@/lib/transcript";
import type { Typed } from "@/lib/turn-text";
import { canJoin, canStartAt, changeLabel, turnKeys } from "@/lib/turns";
import { useTurnChanges } from "@/lib/use-turn-changes";
import { asDocx } from "@/lib/docx";
import { Header } from "./Header";
import { TurnRow, type Choosing, type TurnActions } from "./TurnRow";

/** The transcript next to an interview's item (apps/binder/docs/format.md). */
export const transcriptPathOf = (item: string) =>
  item.replace(/\.md$/i, "") + ".transcript.md";

/**
 * Checking a transcript: the speakers to rename and every turn to correct, give to another
 * speaker, split or join, each change in the binder at once, then Mark as checked.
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
  const names = speakersIn(turns);
  const keys = turnKeys(turns);
  const list = useRef<HTMLOListElement>(null);
  /** The turns that show the speakers to choose from, by their keys. */
  const [choosing, setChoosing] = useState<{
    keys: string[];
    from: Choosing;
  } | null>(null);
  const [note, setNote] = useState<{
    id: number;
    text: string;
    undo: () => void;
  } | null>(null);
  const changes = useTurnChanges({
    binder: page.binder,
    itemPath,
    path,
    seconds: recording.seconds,
    list,
    onChanged: (made, undo) => {
      setChoosing(null);
      setNote((last) => ({ id: (last?.id ?? 0) + 1, text: changeLabel(made), undo }));
    },
  });

  /** What can be done with a turn, as it shows at `index`. */
  const actionsOf = (turn: Turn, index: number): TurnActions => ({
    onSpeaker: (speaker) => {
      setChoosing(null);
      changes.make({ kind: "speaker", index, speaker }, turn);
    },
    onPart: (from, to, speaker) => {
      changes.make({ kind: "part", index, from, to, speaker }, turn);
    },
    onSplit: (at) => {
      const made = changes.make({ kind: "split", index, at }, turn, () => ({
        index: index + 1,
        at: 0,
      }));
      // Mostly one of the two is someone else's: both ask whose they are.
      if (made) setChoosing({ keys: made.slice(index, index + 2), from: "names" });
    },
    onJoin: (which) => {
      const at = which === "above" ? index : index + 1;
      const joined = turns[at];
      if (!joined) return;
      changes.make({ kind: "join", index: at }, joined, (before) => ({
        index: at - 1,
        at: before[at - 1]!.text.length,
      }));
    },
    onStart: (time) => {
      changes.make({ kind: "time", index, time }, turn);
    },
  });

  // A click elsewhere leaves the speaker as it is. The choices close once the click has landed:
  // closing moves the rows below, away from under the pointer.
  useEffect(() => {
    if (!choosing) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      timer = setTimeout(() => setChoosing(null));
    };
    const outside = (event: Event) => {
      if ((event.target as Element | null)?.closest?.("[data-speaker-choice]")) return;
      // A name being typed is taken as its field is left.
      if (document.activeElement?.closest("input")) return;
      document.addEventListener("pointerup", release, { once: true });
      document.addEventListener("pointercancel", release, { once: true });
    };
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", release);
      clearTimeout(timer);
    };
  }, [choosing]);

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
            href={interviewPage(recording.binder.id, recording)}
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
                names={names}
                disabled={busy}
                saved={page.saved}
                onRename={(from, to) => change({ speakers: [{ from, to }] })}
              />
              <ol ref={list} className="mt-3">
                {turns.map((turn, index) => (
                  <TurnRow
                    key={keys[index]}
                    turn={turn}
                    names={names}
                    marks={turn.time === null ? [] : (marks.get(turn.time) ?? [])}
                    playing={
                      playing !== null &&
                      turn.time !== null &&
                      playing >= turn.time &&
                      (turns[index + 1]?.time == null ||
                        playing < turns[index + 1]!.time!)
                    }
                    choosing={
                      choosing?.keys.includes(keys[index]!) ? choosing.from : null
                    }
                    above={canJoin(turns, index)}
                    below={canJoin(turns, index + 1)}
                    startAt={
                      audioUrl && playing !== null
                        ? { time: playing, possible: canStartAt(turns, index, playing) }
                        : null
                    }
                    typed={changes.typed}
                    actions={actionsOf(turn, index)}
                    onChoose={(from) =>
                      setChoosing(from && { keys: [keys[index]!], from })
                    }
                    onPlay={
                      audioUrl && turn.time !== null
                        ? (from = turn.time!) => player.current?.playFrom(from)
                        : undefined
                    }
                    onText={(text) => {
                      setChoosing(null);
                      changes.write(index, turn, text);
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
      <div role="status">
        {note && (
          <ChangeNote
            key={note.id}
            text={note.text}
            typed={changes.typed}
            onUndo={() => {
              note.undo();
              setNote(null);
            }}
            onClose={() => setNote(null)}
          />
        )}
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
            onFocus={(event) => event.target.select()}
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

/** How long the message about a change stays, with its Undo. */
const NOTE_MS = 8_000;

/** Says what changed at the foot of the screen, and takes it back: with its button or Ctrl+Z. */
function ChangeNote({
  text,
  typed,
  onUndo,
  onClose,
}: {
  text: string;
  typed: Typed;
  onUndo: () => void;
  onClose: () => void;
}) {
  const latest = useRef({ onUndo, onClose });
  useEffect(() => {
    latest.current = { onUndo, onClose };
  });
  useEffect(() => {
    const timer = setTimeout(() => latest.current.onClose(), NOTE_MS);
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "z" || event.shiftKey || event.altKey) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      // While something is typed, it takes back the typing.
      if (typed.current || event.target instanceof HTMLInputElement) return;
      event.preventDefault();
      latest.current.onUndo();
    };
    window.addEventListener("keydown", key, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", key, true);
    };
  }, [typed]);
  return (
    <div className="absolute bottom-6 left-1/2 z-20 flex h-9 -translate-x-1/2 items-center gap-3 rounded-lg bg-popover pr-1.5 pl-3 text-[13px] whitespace-nowrap shadow-(--pop-shadow)">
      <span className="max-w-72 truncate">{text}</span>
      <button
        type="button"
        className="h-6 rounded-md px-2 font-medium text-tint-foreground outline-none hover:bg-tint-soft focus-visible:ring-2 focus-visible:ring-ring"
        onMouseDown={(event) => event.preventDefault()}
        onClick={onUndo}
      >
        {t("Undo")}
      </button>
    </div>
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
