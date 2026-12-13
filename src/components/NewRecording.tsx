import { useEffect, useRef, useState } from "react";
import { Mic, Plus, ShieldCheck, Square, Upload } from "lucide-react";
import { currentLanguage, t } from "@scholarkit/i18n";
import {
  Dialog,
  PRIMARY_BUTTON,
  QUIET_BUTTON,
  messageOf,
} from "@scholarkit/editor/components/Dialog";
import { Select } from "@scholarkit/editor/components/Select";
import type { ServerProject } from "@scholarkit/editor/lib/account";
import { cn } from "@scholarkit/editor/lib/cn";
import { planName } from "@scholarkit/account-menu";
import { accountPage } from "@scholarkit/account-menu/addresses";
import { CREDITS_PATH } from "@scholarkit/account-menu/plans";
import { server, uploadAudio, type RecordingList } from "@/lib/server";
import {
  hoursOf,
  languageName,
  lengthOf,
  sizeOf,
  SPOKEN_LANGUAGES,
} from "@/lib/format";
import { clock } from "@/lib/transcript";
import { ACCEPT } from "./Recordings";
import { WaveIcon } from "./Mark";

/** How New recording opens: with a file to upload, or to record in the browser. */
export type Start = { mode: "upload"; file?: File } | { mode: "record" };

/** A recording ready to send: the file, how long it is, and where it came from. */
interface Picked {
  file: Blob;
  name: string;
  seconds: number;
  recorded: boolean;
}

const FIELD =
  "h-8 w-full rounded-md border bg-background px-2.5 text-[13px] outline-none focus:border-ring";
const NEW_BINDER = "\u0000new";
/** The account's default binder, which the first recording makes: Transcriptions. */
const DEFAULT_BINDER = "\u0000default";
const MAX_SECONDS = 3 * 60 * 60;

/** A file's name without its extension: "P09 interview.m4a" is "P09 interview". */
const bareName = (name: string) => name.replace(/\.[^.]+$/, "").trim();

/** How long an audio or video file is, as the browser reads it; null when it can't. */
export function durationOf(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const media = document.createElement(
      file.type.startsWith("video/") ? "video" : "audio",
    );
    const done = (seconds: number | null) => {
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    media.preload = "metadata";
    media.onloadedmetadata = () =>
      done(
        Number.isFinite(media.duration) && media.duration > 0 ? media.duration : null,
      );
    media.onerror = () => done(null);
    media.src = url;
  });
}

/** A comma-separated field as a list. */
const listOf = (text: string) =>
  text
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

/** Where the choice to keep recordings in the binder is kept, in this browser. */
const KEEP = "rapport.keep";

export function NewRecording({
  start,
  list,
  binders,
  plan,
  onClose,
  onSent,
}: {
  start: Start;
  list: RecordingList;
  binders: ServerProject[];
  plan?: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [mode, setMode] = useState(start.mode);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [reading, setReading] = useState(
    start.mode === "upload" && Boolean(start.file),
  );
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("");
  const [speakers, setSpeakers] = useState("");
  const [terms, setTerms] = useState("");
  const [binder, setBinder] = useState(list.defaultBinder ?? DEFAULT_BINDER);
  const [newBinder, setNewBinder] = useState("");
  // Whether the recording stays in the binder: the last choice, kept in this browser.
  const [keep, setKeep] = useState(() => localStorage.getItem(KEEP) !== "no");
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState<number | null>(null);
  const stop = useRef<AbortController | null>(null);

  /** Takes a recording once its length is known; null: the browser can't tell it. */
  function take(
    file: Blob,
    fileName: string,
    recorded: boolean,
    length: number | null,
  ) {
    setReading(false);
    setProblem(null);
    if (!length) {
      setProblem(
        t(
          "Rapport can't tell how long this recording is. Try an .m4a, .mp3 or .wav file.",
        ),
      );
      return;
    }
    setPicked({ file, name: fileName, seconds: Math.ceil(length), recorded });
    setName((current) => current || bareName(fileName));
  }

  function pick(file: File) {
    setReading(true);
    void durationOf(file).then((length) => take(file, file.name, false, length));
  }

  useEffect(() => {
    if (start.mode !== "upload" || !start.file) return;
    const file = start.file;
    let live = true;
    void durationOf(file).then(
      (length) => live && take(file, file.name, false, length),
    );
    return () => {
      live = false;
    };
    // Only the file it opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { used, limit } = list.minutes;
  const minutes = picked ? Math.max(1, Math.ceil(picked.seconds / 60)) : 0;
  const left = Math.max(0, limit - used);
  const tooLong = picked !== null && picked.seconds > MAX_SECONDS;
  const noRoom = picked !== null && minutes > left;
  const binderOptions = [
    ...(list.defaultBinder
      ? []
      : [
          {
            value: DEFAULT_BINDER,
            label: t("A new Transcriptions binder"),
            icon: <span className="binder-dot" aria-hidden />,
          },
        ]),
    ...binders.map((entry) => ({
      value: entry.id,
      label:
        entry.id === list.defaultBinder
          ? t("{binder} · default", { binder: entry.name })
          : entry.name,
      icon: <span className="binder-dot" aria-hidden />,
    })),
    {
      value: NEW_BINDER,
      label: t("New binder…"),
      icon: <Plus className="size-3.5" aria-hidden />,
    },
  ];

  async function send() {
    if (!picked) return;
    setProblem(null);
    setSending(0);
    const controller = new AbortController();
    stop.current = controller;
    try {
      const made = await server.create({
        name: name.trim(),
        ...(binder === NEW_BINDER
          ? { newBinder: newBinder.trim() }
          : { binder: binder === DEFAULT_BINDER ? null : binder }),
        language: language || null,
        speakers: listOf(speakers),
        terms: listOf(terms),
        seconds: picked.seconds,
        size: picked.file.size,
        keep,
      });
      await uploadAudio(made.id, picked.file, setSending, controller.signal);
      onSent();
    } catch (error) {
      setSending(null);
      if (error instanceof DOMException && error.name === "AbortError") return;
      setProblem(messageOf(error));
    }
  }

  return (
    <Dialog
      title={t("New recording")}
      className="new-recording"
      onClose={() => {
        stop.current?.abort();
        onClose();
      }}
    >
      <div
        className="mt-3 grid grid-cols-2 rounded-lg bg-muted p-0.5 text-[13px]"
        role="tablist"
      >
        {(
          [
            [
              "upload",
              t("Upload"),
              <Upload key="i" className="size-3.5" aria-hidden />,
            ],
            ["record", t("Record"), <Mic key="i" className="size-3.5" aria-hidden />],
          ] as const
        ).map(([value, label, icon]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            disabled={sending !== null}
            className={cn(
              "flex h-7 items-center justify-center gap-1.5 rounded-md text-muted-foreground",
              mode === value && "bg-background font-medium text-foreground shadow-xs",
            )}
            onClick={() => setMode(value)}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3">
        {picked ? (
          <div className="flex items-center gap-3 rounded-lg border bg-muted/50 px-3 py-2.5">
            <WaveIcon className="size-5 flex-none text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{picked.name}</p>
              <p className="text-xs text-muted-foreground">
                {[
                  picked.recorded ? t("Recorded in the browser") : t("Recording"),
                  lengthOf(picked.seconds),
                  sizeOf(picked.file.size),
                ].join(" · ")}
              </p>
            </div>
            {sending === null && (
              <button
                type="button"
                className="text-[13px] font-medium text-tint-foreground hover:underline"
                onClick={() => setPicked(null)}
              >
                {t("Change")}
              </button>
            )}
          </div>
        ) : mode === "upload" ? (
          <label className="flex cursor-pointer flex-col items-center rounded-lg border border-dashed px-4 py-5 text-center hover:bg-muted/50">
            <Upload className="size-4 text-muted-foreground" aria-hidden />
            <span className="mt-2 text-[13px] font-medium">
              {reading ? t("Reading the recording…") : t("Choose a recording")}
            </span>
            <span className="mt-0.5 text-xs text-muted-foreground">
              {t("Audio or video up to 3 hours: .m4a, .mp3, .wav, .mp4.")}
            </span>
            <input
              type="file"
              accept={ACCEPT}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) pick(file);
              }}
            />
          </label>
        ) : (
          <Recorder
            onDone={(file, seconds) => {
              const stamp = new Date().toLocaleString(currentLanguage(), {
                dateStyle: "medium",
                timeStyle: "short",
              });
              take(file, t("Recording of {time}", { time: stamp }), true, seconds);
            }}
          />
        )}
      </div>

      <div className="mt-4 grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 text-[13px] max-sm:grid-cols-1">
        <label htmlFor="recording-name" className="text-muted-foreground">
          {t("Name")}
        </label>
        <input
          id="recording-name"
          className={FIELD}
          value={name}
          maxLength={200}
          placeholder={t("Interview with P09")}
          onChange={(event) => setName(event.target.value)}
        />
        <label htmlFor="recording-language" className="text-muted-foreground">
          {t("Language")}
        </label>
        <Select
          id="recording-language"
          className={cn(FIELD, "max-w-60")}
          value={language}
          options={[
            { value: "", label: t("Find it for me") },
            ...SPOKEN_LANGUAGES.map((code) => ({
              value: code,
              label: languageName(code, currentLanguage()),
            })),
          ]}
          onChange={setLanguage}
        />
        <label htmlFor="recording-speakers" className="text-muted-foreground">
          {t("Speakers")}
        </label>
        <input
          id="recording-speakers"
          className={FIELD}
          value={speakers}
          placeholder={t("Found for you. Or names, the interviewer first: You, P09")}
          onChange={(event) => setSpeakers(event.target.value)}
        />
        <label htmlFor="recording-terms" className="text-muted-foreground">
          {t("Names and terms")}
        </label>
        <input
          id="recording-terms"
          className={FIELD}
          value={terms}
          placeholder={t("Words to spell right: Brightspace, Kahneman")}
          onChange={(event) => setTerms(event.target.value)}
        />
        <label htmlFor="recording-binder" className="text-muted-foreground">
          {t("Save in binder")}
        </label>
        <div className="flex min-w-0 flex-wrap gap-2">
          <Select
            id="recording-binder"
            className={cn(FIELD, "max-w-72")}
            value={binder}
            options={binderOptions}
            onChange={setBinder}
          />
          {binder === NEW_BINDER && (
            <input
              aria-label={t("The new binder's name")}
              className={cn(FIELD, "max-w-60")}
              value={newBinder}
              maxLength={200}
              placeholder={t("Name of the new binder")}
              onChange={(event) => setNewBinder(event.target.value)}
            />
          )}
        </div>
        <span />
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            className="size-3.5 accent-primary"
            checked={keep}
            onChange={(event) => {
              setKeep(event.target.checked);
              localStorage.setItem(KEEP, event.target.checked ? "yes" : "no");
            }}
          />
          {t("Keep the recording in the binder")}
        </label>
      </div>

      <p className="mt-4 flex gap-2.5 rounded-lg bg-muted/60 px-3 py-2.5 text-xs leading-relaxed">
        <ShieldCheck
          className="mt-0.5 size-4 flex-none text-tint-foreground"
          aria-hidden
        />
        {keep
          ? t(
              "Transcribed by Mistral in the EU. The transcript and the recording are saved in the binder as an interview, to listen to there; the recording counts toward your storage.",
            )
          : t(
              "Transcribed by Mistral in the EU. The transcript is saved in the binder as an interview; we delete the recording once it's transcribed.",
            )}
      </p>

      <div className="mt-3 flex min-h-5 items-center gap-2 text-xs text-muted-foreground">
        {sending !== null ? (
          <>
            <span>
              {t("Sending… {percent}%", { percent: Math.round(sending * 100) })}
            </span>
            <span className="h-1 w-32 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full bg-primary-fill"
                style={{ width: `${Math.round(sending * 100)}%` }}
              />
            </span>
          </>
        ) : tooLong ? (
          <span className="text-destructive">
            {t("A recording can be at most 3 hours long.")}
          </span>
        ) : noRoom ? (
          <span className="text-destructive">
            {list.credits
              ? t(
                  "This recording needs {needed}, and your AI credits have room for {left}.",
                  {
                    needed: lengthOf(minutes * 60),
                    left: left ? lengthOf(left * 60) : t("0 min"),
                  },
                )
              : t("This recording needs {needed}, and this month has {left} left.", {
                  needed: lengthOf(minutes * 60),
                  left: left ? lengthOf(left * 60) : t("0 min"),
                })}{" "}
            {list.credits && (plan === "plus" || plan === "pro") && (
              <a
                className="font-medium text-foreground underline underline-offset-2"
                href={accountPage(CREDITS_PATH)}
              >
                {t("Buy credits")}
              </a>
            )}
          </span>
        ) : (
          picked && (
            <>
              {plan && plan !== "free" && (
                <span className="rounded-full border border-tint-edge bg-tint-soft px-1.5 text-[11px] text-tint-foreground">
                  {planName(plan, { t })}
                </span>
              )}
              <span>
                {list.credits
                  ? t("Room for about {left} more transcription after this one.", {
                      left:
                        limit - used - minutes > 0
                          ? lengthOf((limit - used - minutes) * 60)
                          : t("0 min"),
                    })
                  : t("Uses {needed} of your {limit} this month. {left} left.", {
                      needed: lengthOf(minutes * 60),
                      limit: hoursOf(limit),
                      left:
                        limit - used - minutes > 0
                          ? lengthOf((limit - used - minutes) * 60)
                          : t("0 min"),
                    })}
              </span>
            </>
          )
        )}
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {problem}
        </p>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          className={QUIET_BUTTON}
          onClick={() => {
            stop.current?.abort();
            onClose();
          }}
        >
          {t("Cancel")}
        </button>
        <button
          type="button"
          className={PRIMARY_BUTTON}
          disabled={
            !picked ||
            !name.trim() ||
            (binder === NEW_BINDER && !newBinder.trim()) ||
            tooLong ||
            noRoom ||
            sending !== null
          }
          onClick={() => void send()}
        >
          {t("Transcribe")}
        </button>
      </div>
    </Dialog>
  );
}

/** Records from the microphone, as webm or what the browser makes. */
function Recorder({ onDone }: { onDone: (file: Blob, seconds: number) => void }) {
  const [state, setState] = useState<"idle" | "recording">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const started = useRef(0);

  useEffect(() => {
    if (state !== "recording") return;
    const timer = setInterval(
      () => setElapsed((Date.now() - started.current) / 1000),
      500,
    );
    return () => clearInterval(timer);
  }, [state]);

  // Closing the dialog stops the microphone.
  useEffect(
    () => () => {
      const current = recorder.current;
      if (current && current.state !== "inactive") {
        current.onstop = null;
        current.stop();
        current.stream.getTracks().forEach((track) => track.stop());
      }
    },
    [],
  );

  async function begin() {
    setProblem(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream);
      const parts: Blob[] = [];
      media.ondataavailable = (event) => event.data.size && parts.push(event.data);
      media.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const seconds = (Date.now() - started.current) / 1000;
        const type = (media.mimeType || "audio/webm").split(";")[0]!;
        onDone(new Blob(parts, { type }), Math.max(1, seconds));
      };
      recorder.current = media;
      started.current = Date.now();
      setElapsed(0);
      media.start(1000);
      setState("recording");
    } catch {
      setProblem(
        t("Rapport can't use the microphone. Allow it in the browser and try again."),
      );
    }
  }

  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed px-4 py-5 text-center">
      {state === "idle" ? (
        <button
          type="button"
          className={cn(PRIMARY_BUTTON, "inline-flex items-center gap-1.5")}
          onClick={() => void begin()}
        >
          <Mic className="size-3.5" aria-hidden />
          {t("Start recording")}
        </button>
      ) : (
        <button
          type="button"
          className={cn(PRIMARY_BUTTON, "inline-flex items-center gap-1.5")}
          onClick={() => {
            recorder.current?.stop();
            setState("idle");
          }}
        >
          <Square className="size-3 fill-current" aria-hidden />
          {t("Stop at {time}", { time: clock(elapsed) })}
        </button>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {state === "recording"
          ? t("Recording. Keep this tab open.")
          : t("Records from your microphone, up to 3 hours.")}
      </p>
      {problem && <p className="mt-2 text-xs text-destructive">{problem}</p>}
    </div>
  );
}
