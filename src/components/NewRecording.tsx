import { useEffect, useRef, useState } from "react";
import { History, Mic, Plus, ShieldCheck, Square, Upload, X } from "lucide-react";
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
import {
  server,
  uploadAudio,
  type LastRecording,
  type RecordingList,
} from "@/lib/server";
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

/** How New recording opens: with files to upload, or to record in the browser. */
export type Start = { mode: "upload"; files?: File[] } | { mode: "record" };

/** A recording ready to send: the file, the name it gets, how long it is, where it came from. */
interface Picked {
  file: Blob;
  fileName: string;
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
/** Recordings sent at once; the API takes 30 an hour. */
const MAX_FILES = 20;

/** A file's name without its extension: "P09 interview.m4a" is "P09 interview". */
const bareName = (name: string) => name.replace(/\.[^.]+$/, "").trim();

/** The minutes a recording counts: whole minutes, at least one. */
const minutesOf = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));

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

/** Files with their lengths, as the browser reads them. */
const lengthsOf = (files: File[]) =>
  Promise.all(
    files.map(async (file) => ({
      file,
      fileName: file.name,
      recorded: false,
      length: await durationOf(file),
    })),
  );

/** A comma-separated field as a list. */
const listOf = (text: string) =>
  text
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

/** Where the choice to keep recordings in the binder is kept, in this browser. */
const KEEP = "rapport.keep";

/** The fields New recording fills in from the last recording in a binder. */
interface Filled {
  language: string;
  speakers: string;
  terms: string;
}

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
  const [picked, setPicked] = useState<Picked[]>([]);
  const [reading, setReading] = useState(
    start.mode === "upload" && Boolean(start.files?.length),
  );
  // The name typed before a recording is picked; the recording takes it.
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("");
  const [speakers, setSpeakers] = useState("");
  const [terms, setTerms] = useState("");
  const [binder, setBinder] = useState(list.defaultBinder ?? DEFAULT_BINDER);
  const [newBinder, setNewBinder] = useState("");
  // Whether the recording stays in the binder: the last choice, kept in this browser.
  const [keep, setKeep] = useState(() => localStorage.getItem(KEEP) !== "no");
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState<{ index: number; part: number } | null>(null);
  // The binder whose last recording filled in the fields, and what it filled in.
  const [remembered, setRemembered] = useState<string | null>(null);
  const filled = useRef<Filled | null>(null);
  const stop = useRef<AbortController | null>(null);
  const many = picked.length > 1;

  /** Adds recordings once their lengths are known; one recorded in the browser replaces all. */
  function take(
    found: Array<{
      file: Blob;
      fileName: string;
      recorded: boolean;
      length: number | null;
    }>,
  ) {
    setReading(false);
    setProblem(null);
    const unreadable = found.filter((entry) => !entry.length);
    const readable = found.filter((entry) => entry.length);
    if (unreadable.length)
      setProblem(
        unreadable.length === 1 && found.length === 1
          ? t(
              "Rapport can't tell how long this recording is. Try an .m4a, .mp3 or .wav file.",
            )
          : t(
              "Rapport can't tell how long {files} is, so it's left out. Try an .m4a, .mp3 or .wav file.",
              { files: unreadable.map((entry) => entry.fileName).join(", ") },
            ),
      );
    if (!readable.length) return;
    setPicked((current) => {
      const next = [
        ...(readable.some((entry) => entry.recorded) ? [] : current),
        ...readable.map((entry, i) => ({
          file: entry.file,
          fileName: entry.fileName,
          name:
            current.length === 0 && i === 0 && name.trim()
              ? name.trim()
              : bareName(entry.fileName),
          seconds: Math.ceil(entry.length!),
          recorded: entry.recorded,
        })),
      ];
      if (next.length > MAX_FILES)
        setProblem(
          t("Rapport sends at most {count} recordings at once.", { count: MAX_FILES }),
        );
      return next.slice(0, MAX_FILES);
    });
  }

  function pick(files: File[]) {
    if (!files.length) return;
    setReading(true);
    void lengthsOf(files).then(take);
  }

  useEffect(() => {
    if (start.mode !== "upload" || !start.files?.length) return;
    let live = true;
    void lengthsOf(start.files).then((found) => live && take(found));
    return () => {
      live = false;
    };
    // Only the files it opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The last recording in the binder fills in the fields left empty, or still as it filled them.
  useEffect(() => {
    let live = true;
    const fill = (next: Filled | null, from: string | null) => {
      const before = filled.current;
      const swap = (current: string, field: keyof Filled) =>
        current === "" || current === before?.[field] ? (next?.[field] ?? "") : current;
      setLanguage((current) => swap(current, "language"));
      setSpeakers((current) => swap(current, "speakers"));
      setTerms((current) => swap(current, "terms"));
      filled.current = next;
      setRemembered(from);
    };
    if (binder === NEW_BINDER || binder === DEFAULT_BINDER) {
      fill(null, null);
      return;
    }
    server.lastIn(binder).then(
      (last: LastRecording) => {
        if (!live) return;
        const next = {
          language: last.language ?? "",
          speakers: last.interviewer ?? "",
          terms: last.terms.join(", "),
        };
        const any = next.language || next.speakers || next.terms;
        fill(
          any ? next : null,
          any ? (binders.find((entry) => entry.id === binder)?.name ?? null) : null,
        );
      },
      // An older server: nothing to fill in.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [binder, binders]);

  const { used, limit } = list.minutes;
  const seconds = picked.reduce((sum, entry) => sum + entry.seconds, 0);
  const minutes = picked.reduce((sum, entry) => sum + minutesOf(entry.seconds), 0);
  const left = Math.max(0, limit - used);
  const tooLong = picked.some((entry) => entry.seconds > MAX_SECONDS);
  const noRoom = picked.length > 0 && minutes > left;
  const single = picked.length === 1 ? picked[0]! : null;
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

  const rename = (index: number, next: string) =>
    setPicked((current) =>
      current.map((entry, i) => (i === index ? { ...entry, name: next } : entry)),
    );

  /** Sends the recordings one after another; those sent leave the list. */
  async function send() {
    if (!picked.length) return;
    setProblem(null);
    const controller = new AbortController();
    stop.current = controller;
    const going = [...picked];
    // A new binder is made with the first recording; the others go to it.
    let target: { binder?: string | null; newBinder?: string } =
      binder === NEW_BINDER
        ? { newBinder: newBinder.trim() }
        : { binder: binder === DEFAULT_BINDER ? null : binder };
    for (const [index, entry] of going.entries()) {
      setSending({ index, part: 0 });
      try {
        const made = await server.create({
          name: entry.name.trim(),
          ...target,
          language: language || null,
          speakers: listOf(speakers),
          terms: listOf(terms),
          seconds: entry.seconds,
          size: entry.file.size,
          keep,
        });
        if (target.newBinder && made.binder) target = { binder: made.binder.id };
        await uploadAudio(
          made.id,
          entry.file,
          (part) => setSending({ index, part }),
          controller.signal,
        );
      } catch (error) {
        setSending(null);
        // The ones sent are on their way: what's left stays, to try again.
        setPicked(going.slice(index));
        if (target.binder && binder === NEW_BINDER) setBinder(target.binder);
        if (error instanceof DOMException && error.name === "AbortError") return;
        setProblem(
          going.length > 1
            ? t("{name} wasn't sent: {problem}", {
                name: entry.name,
                problem: messageOf(error),
              })
            : messageOf(error),
        );
        return;
      }
    }
    onSent();
  }

  const percent = sending ? Math.round(sending.part * 100) : 0;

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
        {many ? (
          <div className="rounded-lg border">
            <div className="flex items-center justify-between gap-3 border-b px-3 py-2 text-xs text-muted-foreground">
              <span>
                {t("{count} recordings · {length}", {
                  count: picked.length,
                  length: lengthOf(seconds),
                })}
              </span>
              {sending === null && picked.length < MAX_FILES && (
                <label className="cursor-pointer font-medium text-tint-foreground hover:underline">
                  {t("Add more")}
                  <input
                    type="file"
                    accept={ACCEPT}
                    multiple
                    className="sr-only"
                    onChange={(event) => {
                      const files = [...(event.target.files ?? [])];
                      event.target.value = "";
                      pick(files);
                    }}
                  />
                </label>
              )}
            </div>
            <ul className="max-h-56 overflow-y-auto">
              {picked.map((entry, index) => (
                <li
                  key={`${entry.fileName}-${index}`}
                  className="flex items-center gap-2.5 border-b px-3 py-1.5 last:border-b-0"
                >
                  <WaveIcon className="size-4 flex-none text-muted-foreground" />
                  <input
                    aria-label={t("Name of {file}", { file: entry.fileName })}
                    className="h-7 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 text-[13px] font-medium outline-none hover:border-border focus:border-ring"
                    value={entry.name}
                    maxLength={200}
                    disabled={sending !== null}
                    onChange={(event) => rename(index, event.target.value)}
                  />
                  <span
                    className={cn(
                      "flex-none text-xs text-muted-foreground",
                      entry.seconds > MAX_SECONDS && "text-destructive",
                    )}
                  >
                    {sending?.index === index
                      ? t("Sending… {percent}%", { percent })
                      : sending && index < sending.index
                        ? t("Sent")
                        : [lengthOf(entry.seconds), sizeOf(entry.file.size)].join(
                            " · ",
                          )}
                  </span>
                  {sending === null && (
                    <button
                      type="button"
                      aria-label={t("Leave out {file}", { file: entry.fileName })}
                      title={t("Leave out")}
                      className="grid size-6 flex-none place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                      onClick={() =>
                        setPicked((current) => current.filter((_, i) => i !== index))
                      }
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : single ? (
          <div className="flex items-center gap-3 rounded-lg border bg-muted/50 px-3 py-2.5">
            <WaveIcon className="size-5 flex-none text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{single.fileName}</p>
              <p className="text-xs text-muted-foreground">
                {[
                  single.recorded ? t("Recorded in the browser") : t("Recording"),
                  lengthOf(single.seconds),
                  sizeOf(single.file.size),
                ].join(" · ")}
              </p>
            </div>
            {sending === null && (
              <button
                type="button"
                className="text-[13px] font-medium text-tint-foreground hover:underline"
                onClick={() => {
                  setName(single.name);
                  setPicked([]);
                }}
              >
                {t("Change")}
              </button>
            )}
          </div>
        ) : mode === "upload" ? (
          <label className="flex cursor-pointer flex-col items-center rounded-lg border border-dashed px-4 py-5 text-center hover:bg-muted/50">
            <Upload className="size-4 text-muted-foreground" aria-hidden />
            <span className="mt-2 text-[13px] font-medium">
              {reading ? t("Reading the recordings…") : t("Choose recordings")}
            </span>
            <span className="mt-0.5 text-xs text-muted-foreground">
              {t("Audio or video up to 3 hours: .m4a, .mp3, .wav, .mp4.")}
            </span>
            <input
              type="file"
              accept={ACCEPT}
              multiple
              className="sr-only"
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                pick(files);
              }}
            />
          </label>
        ) : (
          <Recorder
            onDone={(file, length) => {
              const stamp = new Date().toLocaleString(currentLanguage(), {
                dateStyle: "medium",
                timeStyle: "short",
              });
              take([
                {
                  file,
                  fileName: t("Recording of {time}", { time: stamp }),
                  recorded: true,
                  length,
                },
              ]);
            }}
          />
        )}
      </div>

      <div className="mt-4 grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 text-[13px] max-sm:grid-cols-1">
        {!many && (
          <>
            <label htmlFor="recording-name" className="text-muted-foreground">
              {t("Name")}
            </label>
            <input
              id="recording-name"
              className={FIELD}
              value={single ? single.name : name}
              maxLength={200}
              placeholder={t("Interview with P09")}
              onChange={(event) =>
                single ? rename(0, event.target.value) : setName(event.target.value)
              }
            />
          </>
        )}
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
          placeholder={
            many
              ? t(
                  "Found for you. Or the names in every recording, the interviewer first: You",
                )
              : t("Found for you. Or names, the interviewer first: You, P09")
          }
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
        {remembered && (
          <>
            <span className="max-sm:hidden" />
            <p className="-mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <History className="size-3.5 flex-none" aria-hidden />
              <span className="min-w-0">
                {t("Filled in from your last recording in {binder}.", {
                  binder: remembered,
                })}
              </span>
              <button
                type="button"
                className="font-medium text-tint-foreground hover:underline"
                onClick={() => {
                  setLanguage("");
                  setSpeakers("");
                  setTerms("");
                  filled.current = null;
                  setRemembered(null);
                }}
              >
                {t("Clear")}
              </button>
            </p>
          </>
        )}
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
          {many
            ? t("Keep the recordings in the binder")
            : t("Keep the recording in the binder")}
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
              {many
                ? t("Sending {current} of {count}… {percent}%", {
                    current: sending.index + 1,
                    count: picked.length,
                    percent,
                  })
                : t("Sending… {percent}%", { percent })}
            </span>
            <span className="h-1 w-32 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full bg-primary-fill"
                style={{ width: `${percent}%` }}
              />
            </span>
          </>
        ) : tooLong ? (
          <span className="text-destructive">
            {many
              ? t("Each recording can be at most 3 hours long.")
              : t("A recording can be at most 3 hours long.")}
          </span>
        ) : noRoom ? (
          <span className="text-destructive">
            {(() => {
              const values = {
                needed: lengthOf(minutes * 60),
                left: left ? lengthOf(left * 60) : t("0 min"),
              };
              if (many)
                return list.credits
                  ? t(
                      "These recordings need {needed}, and your AI credits have room for {left}.",
                      values,
                    )
                  : t(
                      "These recordings need {needed}, and this month has {left} left.",
                      values,
                    );
              return list.credits
                ? t(
                    "This recording needs {needed}, and your AI credits have room for {left}.",
                    values,
                  )
                : t(
                    "This recording needs {needed}, and this month has {left} left.",
                    values,
                  );
            })()}{" "}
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
          picked.length > 0 && (
            <>
              {plan && plan !== "free" && (
                <span className="rounded-full border border-tint-edge bg-tint-soft px-1.5 text-[11px] text-tint-foreground">
                  {planName(plan, { t })}
                </span>
              )}
              <span>
                {list.credits
                  ? many
                    ? t("Room for about {left} more transcription after these.", {
                        left:
                          limit - used - minutes > 0
                            ? lengthOf((limit - used - minutes) * 60)
                            : t("0 min"),
                      })
                    : t("Room for about {left} more transcription after this one.", {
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
            !picked.length ||
            picked.some((entry) => !entry.name.trim()) ||
            (binder === NEW_BINDER && !newBinder.trim()) ||
            tooLong ||
            noRoom ||
            sending !== null
          }
          onClick={() => void send()}
        >
          {many
            ? t("Transcribe {count} recordings", { count: picked.length })
            : t("Transcribe")}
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
