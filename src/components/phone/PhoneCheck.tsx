import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, Pencil, Plus, Share } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { t } from "@scholarkit/i18n";
import {
  ActionButton,
  KeyboardBar,
  KeyboardButton,
  Sheet,
  haptic,
  toast,
} from "@scholarkit/mobile";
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
  type Turn,
} from "@/lib/transcript";
import { selectionIn, turnKey, useTurnText, type Typed } from "@/lib/turn-text";
import { canJoin, changeLabel, speakerName, turnKeys } from "@/lib/turns";
import { useTurnChanges } from "@/lib/use-turn-changes";
import { TurnMarks } from "../TurnMarks";

/** The transcript next to an interview's item (apps/binder/docs/format.md). */
const transcriptPathOf = (item: string) =>
  item.replace(/\.md$/i, "") + ".transcript.md";

/** Hands a file to another app through the phone's share sheet (the recorder plugin's share). */
const shareFile = (name: string, type: string, data: Uint8Array | string) =>
  invoke("plugin:recorder|share", {
    name,
    type,
    data: toBase64(typeof data === "string" ? new TextEncoder().encode(data) : data),
  });

/**
 * Checking a transcript on the phone (mock 6): listen back if the recording is kept, rename the
 * speakers, correct a turn, give it to another speaker, split or join it, then Mark as checked. Every change is in the binder at once, through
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
  const names = speakersIn(turns);
  const keys = turnKeys(turns);
  const list = useRef<HTMLOListElement>(null);
  /** The turn whose speaker is asked, and the one being written in, by their keys. */
  const [asking, setAsking] = useState<string | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const asked = asking === null ? -1 : keys.indexOf(asking);
  const written = writing === null ? -1 : keys.indexOf(writing);
  const changes = useTurnChanges({
    binder: page.binder,
    itemPath,
    path,
    seconds: recording.seconds,
    list,
    onChanged: (made, undo) => {
      haptic("light");
      toast(changeLabel(made), { undo });
    },
  });

  const split = (index: number, at: number) =>
    changes.make({ kind: "split", index, at }, turns[index]!, () => ({
      index: index + 1,
      at: 0,
    }));
  /** Joins a turn to the one above it. The cursor goes along when it is in the words. */
  const join = (index: number) => {
    const turn = turns[index];
    if (!turn) return;
    changes.make(
      { kind: "join", index },
      turn,
      written < 0
        ? undefined
        : (before) => ({ index: index - 1, at: before[index - 1]!.text.length }),
    );
  };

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
              names={names}
              disabled={busy}
              onRename={(from, to) => change({ speakers: [{ from, to }] })}
            />
            <ol ref={list} className="rapport-turns">
              {turns.map((turn, index) => (
                <PhoneTurn
                  key={keys[index]}
                  turn={turn}
                  marks={turn.time === null ? [] : (marks.get(turn.time) ?? [])}
                  playing={
                    playing !== null &&
                    turn.time !== null &&
                    playing >= turn.time &&
                    (turns[index + 1]?.time == null ||
                      playing < turns[index + 1]!.time!)
                  }
                  typed={changes.typed}
                  onSpeaker={() => setAsking(keys[index]!)}
                  onSplit={(at) => split(index, at)}
                  onJoin={() => join(index)}
                  onWriting={(on) =>
                    setWriting((last) =>
                      on ? keys[index]! : last === keys[index] ? null : last,
                    )
                  }
                  onPlay={
                    audioUrl && turn.time !== null
                      ? (from = turn.time!) => player.current?.playFrom(from)
                      : undefined
                  }
                  onText={(text) => changes.write(index, turn, text)}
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
      {transcript !== null && written < 0 && (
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
      <KeyboardBar open={written >= 0} label={t("Change this turn")}>
        <KeyboardButton
          label={t("Split here")}
          onPress={() => {
            const field = list.current?.querySelectorAll("textarea")[written];
            if (field) split(written, selectionIn(field).from);
          }}
        >
          <span className="rapport-key">{t("Split here")}</span>
        </KeyboardButton>
        <KeyboardButton label={t("Join with above")} onPress={() => join(written)}>
          <span
            className="rapport-key"
            data-off={!canJoin(turns, written) || undefined}
          >
            {t("Join with above")}
          </span>
        </KeyboardButton>
        <KeyboardButton
          label={t("Hide the keyboard")}
          onPress={() => (document.activeElement as HTMLElement | null)?.blur()}
        >
          <ChevronDown aria-hidden />
        </KeyboardButton>
      </KeyboardBar>
      {asked >= 0 && (
        <TurnSheet
          turn={turns[asked]!}
          names={names}
          above={canJoin(turns, asked)}
          below={canJoin(turns, asked + 1)}
          onSpeaker={(speaker) => {
            setAsking(null);
            changes.make({ kind: "speaker", index: asked, speaker }, turns[asked]!);
          }}
          onJoin={(which) => {
            setAsking(null);
            join(which === "above" ? asked : asked + 1);
          }}
          onClose={() => setAsking(null)}
        />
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
            onFocus={(event) => event.target.select()}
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
  typed,
  onSpeaker,
  onSplit,
  onJoin,
  onWriting,
  onPlay,
  onText,
}: {
  turn: Turn;
  /** The moments marked while recording that fall in this turn. */
  marks: MarkedMoment[];
  playing: boolean;
  typed: Typed;
  /** Asks who says it. */
  onSpeaker: () => void;
  onSplit: (at: number) => void;
  onJoin: () => void;
  /** The cursor is in its words, or left them. */
  onWriting: (writing: boolean) => void;
  /** Plays the recording from this turn's time, or from the seconds given. */
  onPlay?: (from?: number) => void;
  onText: (text: string) => void;
}) {
  const { field, shown, onChange, onBlur } = useTurnText({
    text: turn.text,
    typedRef: typed,
    onText,
  });
  return (
    <li className="rapport-turn" data-playing={playing || undefined}>
      <p className="rapport-turn-head">
        {turn.time !== null && (
          <button
            type="button"
            className="rapport-turn-speaker"
            aria-haspopup="dialog"
            onClick={onSpeaker}
          >
            <span>{turn.speaker || t("Speaker?")}</span>
            <ChevronDown aria-hidden />
          </button>
        )}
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
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (turn.time !== null) turnKey(event, { onSplit, onJoin });
        }}
        onFocus={() => turn.time !== null && onWriting(true)}
        onBlur={() => {
          onWriting(false);
          onBlur();
        }}
      />
    </li>
  );
}

/** Who says a turn: one of the speakers or a new one; and joining it with its neighbours. */
function TurnSheet({
  turn,
  names,
  above,
  below,
  onSpeaker,
  onJoin,
  onClose,
}: {
  turn: Turn;
  names: string[];
  above: boolean;
  below: boolean;
  onSpeaker: (name: string) => void;
  onJoin: (which: "above" | "below") => void;
  onClose: () => void;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  return (
    <Sheet title={t("Who says this?")} onClose={onClose}>
      <p className="rapport-turn-quote">
        <span>{clock(turn.time ?? 0)}</span> {turn.text}
      </p>
      <ul className="phone-list">
        {names.map((one) => (
          <li key={one}>
            <button
              type="button"
              className="phone-row"
              aria-pressed={one === turn.speaker}
              onClick={() => onSpeaker(one)}
            >
              <span className="min-w-0 flex-1 truncate">{one}</span>
              {one === turn.speaker && (
                <Check aria-hidden className="size-5 text-tint-foreground" />
              )}
            </button>
          </li>
        ))}
        <li>
          {naming ? (
            <form
              className="phone-row"
              onSubmit={(event) => {
                event.preventDefault();
                if (speakerName(name)) onSpeaker(name);
              }}
            >
              <input
                autoFocus
                className="rapport-new-speaker"
                aria-label={t("Name of the new speaker")}
                placeholder={t("Name")}
                value={name}
                maxLength={80}
                enterKeyHint="done"
                onChange={(event) => setName(event.target.value)}
              />
              <button
                type="submit"
                className="rapport-new-speaker-add"
                disabled={!speakerName(name)}
              >
                {t("Add")}
              </button>
            </form>
          ) : (
            <button type="button" className="phone-row" onClick={() => setNaming(true)}>
              <span className="flex-1">{t("New speaker…")}</span>
              <Plus aria-hidden className="size-5 text-muted-foreground" />
            </button>
          )}
        </li>
      </ul>
      {(above || below) && (
        <ul className="phone-list">
          {above && (
            <li>
              <button
                type="button"
                className="phone-row"
                onClick={() => onJoin("above")}
              >
                {t("Join with the turn above")}
              </button>
            </li>
          )}
          {below && (
            <li>
              <button
                type="button"
                className="phone-row"
                onClick={() => onJoin("below")}
              >
                {t("Join with the turn below")}
              </button>
            </li>
          )}
        </ul>
      )}
    </Sheet>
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
