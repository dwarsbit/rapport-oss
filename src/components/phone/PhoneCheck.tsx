import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, Pencil, Share } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { t } from "@scholarkit/i18n";
import { ActionButton, Sheet, haptic } from "@scholarkit/mobile";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import {
  AudioPlayer,
  type PlayerControls,
} from "@scholarkit/editor/components/AudioPlayer";
import { toBase64 } from "@scholarkit/editor/lib/project-doc";
import type { Connect } from "@scholarkit/editor/lib/sync";
import { propertyOf, useBinderPage } from "@/lib/binder-doc";
import { asDocx } from "@/lib/docx";
import { marksIn, type MarkedMoment } from "@/lib/phone";
import type { RapportServer, Recording } from "@/lib/server";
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
import { TurnMarks } from "../TurnMarks";

/** The transcript next to an interview's item (apps/binder/docs/format.md). */
const transcriptPathOf = (item: string) =>
  item.replace(/\.md$/i, "") + ".transcript.md";

/** How long typing rests before the change goes into the binder. */
const WRITE_AFTER_MS = 400;

/** Hands a file to another app through the phone's share sheet (the recorder plugin's share). */
const shareFile = (name: string, type: string, data: Uint8Array | string) =>
  invoke("plugin:recorder|share", {
    name,
    type,
    data: toBase64(typeof data === "string" ? new TextEncoder().encode(data) : data),
  });

/**
 * Checking a transcript on the phone (mock 6): listen back if the recording is kept, rename the
 * speakers, correct a turn, then Mark as checked. Every change is in the binder at once, through
 * the binder's live sync.
 */
export function PhoneCheck({
  recording,
  server,
  connect,
  onBack,
  onChange,
}: {
  recording: Recording;
  server: RapportServer;
  connect: Connect;
  onBack: () => void;
  onChange: (recording: Recording) => void;
}) {
  const binderId = recording.binder?.id ?? "";
  const page = useBinderPage(
    binderId,
    (binder) =>
      transcriptPathOf(
        binder.state === "open"
          ? binder.interviewOf(recording.id, recording.item ?? "")
          : (recording.item ?? ""),
      ),
    connect,
  );
  const path = page.path;
  const itemPath = path.replace(/\.transcript\.md$/i, ".md");
  const itemSource = page.state === "open" ? page.binder.read(itemPath) : null;
  const marks = itemSource ? marksIn(itemSource) : new Map<number, MarkedMoment[]>();
  const recordingName = itemSource ? propertyOf(itemSource, "recording") : "";
  const recordingPath = recordingName
    ? `${itemPath.slice(0, itemPath.lastIndexOf("/") + 1)}${recordingName}`
    : null;
  const audio = recordingPath ? page.binder.asset(recordingPath) : null;
  const audioUrl = useAssetUrl(binderId, audio?.hash ?? null, audio?.type);
  const player = useRef<PlayerControls>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const transcript = page.source === null ? null : readTranscript(page.source);
  const turns = transcript?.turns ?? [];

  async function change(changes: Parameters<RapportServer["change"]>[1]) {
    setBusy(true);
    setProblem(null);
    try {
      onChange(await server.change(recording.id, changes));
      if (changes.checked) haptic("success");
    } catch (error) {
      haptic("error");
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="phone-shell rapport-check">
      <div className="rapport-check-head">
        <button
          type="button"
          className="rapport-check-icon"
          aria-label={t("Back")}
          onClick={onBack}
        >
          <ChevronLeft aria-hidden />
        </button>
        <h1>{recording.name}</h1>
        <button
          type="button"
          className="rapport-check-icon"
          aria-label={t("Share")}
          disabled={page.source === null}
          onClick={() => setSharing(true)}
        >
          <Share aria-hidden />
        </button>
      </div>
      <div className="phone-scroll rapport-check-body">
        {page.state === "failed" ? (
          <p role="alert" className="phone-problem">
            {page.problem}
          </p>
        ) : page.state === "opening" ? (
          <p role="status" className="phone-empty">
            {t("Opening the transcript…")}
          </p>
        ) : transcript === null ? (
          <p role="alert" className="phone-empty">
            {t("This interview is no longer in its binder.")}
          </p>
        ) : (
          <>
            {audioUrl && (
              <div className="rapport-check-player">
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
              onRename={(from, to) => change({ speakers: [{ from, to }] })}
            />
            <ol className="rapport-turns">
              {turns.map((turn, index) => (
                <PhoneTurn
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
          </>
        )}
        {problem && (
          <p role="alert" className="phone-problem mt-3">
            {problem}
          </p>
        )}
      </div>
      {transcript !== null && (
        <div className="rapport-check-foot">
          {recording.status === "checked" ? (
            <p className="rapport-check-done">
              <Check aria-hidden />
              {t("Checked")}
            </p>
          ) : (
            <ActionButton
              className="phone-button phone-primary rapport-send-button"
              state={busy ? "busy" : "idle"}
              busyLabel={t("Saving…")}
              onClick={() => void change({ checked: true })}
            >
              <Check aria-hidden />
              {t("Mark as checked")}
            </ActionButton>
          )}
          <p className="phone-fine mt-2 text-center">
            {page.saved ? t("Every change is in the binder right away.") : t("Saving…")}
          </p>
        </div>
      )}
      {sharing && (
        <ShareSheet
          name={recording.name}
          seconds={recording.seconds}
          source={page.source ?? ""}
          turns={turns}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}

/** A recording kept in the binder, read through the app (the window can't sign in itself). */
function useAssetUrl(binder: string, hash: string | null, type?: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!hash) return;
    let live = true;
    let made: string | null = null;
    invoke<ArrayBuffer>("asset_read", { projectId: binder, hash }).then(
      (bytes) => {
        if (!live) return;
        made = URL.createObjectURL(new Blob([bytes], { type: type ?? "audio/mp4" }));
        setUrl(made);
      },
      // Not to listen to now; the transcript is there all the same.
      () => {},
    );
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [binder, hash, type]);
  return url;
}

/** The speakers as chips: tap one to rename it everywhere in the transcript. */
function Speakers({
  names,
  disabled,
  onRename,
}: {
  names: string[];
  disabled: boolean;
  onRename: (from: string, to: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  if (!names.length) return null;
  const finish = async () => {
    const from = editing;
    const to = draft.trim();
    setEditing(null);
    if (from && to && to !== from) await onRename(from, to);
  };
  return (
    <div className="rapport-speakers">
      <span className="rapport-speakers-label">{t("Speakers")}</span>
      {names.map((name) =>
        editing === name ? (
          <input
            key={name}
            autoFocus
            className="rapport-speaker rapport-speaker-input"
            aria-label={t("New name for {speaker}", { speaker: name })}
            value={draft}
            maxLength={80}
            enterKeyHint="done"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => void finish()}
            onKeyDown={(event) => {
              if (event.key === "Enter") void finish();
            }}
          />
        ) : (
          <button
            key={name}
            type="button"
            className="rapport-speaker"
            disabled={disabled}
            aria-label={t("Rename {speaker} everywhere in the transcript", {
              speaker: name,
            })}
            onClick={() => {
              setEditing(name);
              setDraft(name);
            }}
          >
            {name}
            <Pencil aria-hidden />
          </button>
        ),
      )}
    </div>
  );
}

/** One turn: who speaks and when, the marks in it, and its words to correct. */
function PhoneTurn({
  turn,
  marks,
  playing,
  onPlay,
  onText,
}: {
  turn: Turn;
  /** The moments marked while recording that fall in this turn. */
  marks: MarkedMoment[];
  playing: boolean;
  /** Plays the recording from this turn's time, or from the seconds given. */
  onPlay?: (from?: number) => void;
  onText: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const field = useRef<HTMLTextAreaElement>(null);
  const shown = draft ?? turn.text;

  useEffect(() => {
    const element = field.current;
    if (!element || CSS.supports("field-sizing", "content")) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [shown]);

  return (
    <li className="rapport-turn" data-playing={playing || undefined}>
      <p className="rapport-turn-head">
        {turn.speaker && <b>{turn.speaker}</b>}
        {turn.time !== null &&
          (onPlay ? (
            <button
              type="button"
              className="rapport-turn-time"
              aria-label={t("Listen from {time}", { time: clock(turn.time) })}
              onClick={() => onPlay()}
            >
              {clock(turn.time)}
            </button>
          ) : (
            <span className="rapport-turn-time">{clock(turn.time)}</span>
          ))}
        <TurnMarks marks={marks} className="rapport-turn-mark" onPlay={onPlay} />
      </p>
      <textarea
        ref={field}
        rows={1}
        className="rapport-turn-text"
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
          clearTimeout(timer.current);
          if (draft !== null) onText(draft);
          setDraft(null);
        }}
      />
    </li>
  );
}

/** Share as Word, text, subtitles or the Markdown Binder keeps, to Files, mail or another app. */
function ShareSheet({
  name,
  seconds,
  source,
  turns,
  onClose,
}: {
  name: string;
  seconds: number;
  source: string;
  turns: Turn[];
  onClose: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const file = name.replace(/[\\/:*?"<>|]/g, "-");
  const choices: Array<[string, () => Promise<unknown>]> = [
    [
      t("Word (.docx)"),
      () =>
        shareFile(
          `${file}.docx`,
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          asDocx(name, turns),
        ),
    ],
    [t("Text (.txt)"), () => shareFile(`${file}.txt`, "text/plain", asText(turns))],
    [
      t("Subtitles (.vtt)"),
      () => shareFile(`${file}.vtt`, "text/vtt", asVtt(turns, seconds)),
    ],
    [
      t("Subtitles (.srt)"),
      () => shareFile(`${file}.srt`, "application/x-subrip", asSrt(turns, seconds)),
    ],
    [t("Markdown (.md)"), () => shareFile(`${file}.md`, "text/markdown", source)],
  ];
  return (
    <Sheet title={t("Share the transcript")} onClose={onClose}>
      <ul className="phone-list">
        {choices.map(([label, run]) => (
          <li key={label}>
            <button
              type="button"
              className="phone-row"
              onClick={() =>
                void run().then(onClose, (error: unknown) =>
                  setProblem(messageOf(error)),
                )
              }
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
      {problem && (
        <p className="phone-problem mt-3" role="alert">
          {problem}
        </p>
      )}
    </Sheet>
  );
}
