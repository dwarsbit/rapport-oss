import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, FileText } from "lucide-react";
import { currentLanguage, t, tn } from "@scholarkit/i18n";
import { Sheet, Switch } from "@scholarkit/mobile";
import { languageName, lengthOf, sizeOf, SPOKEN_LANGUAGES } from "@/lib/format";
import type { SendDetails } from "@/lib/queue";
import type { PhoneRecording } from "@/lib/recorder";
import type { LastRecording, RecordingList } from "@/lib/server";

/** The minutes a recording counts: whole minutes, at least one, for each part. */
const minutesOf = (recording: PhoneRecording) =>
  recording.parts.reduce(
    (sum, part) => sum + Math.max(1, Math.ceil(part.seconds / 60)),
    0,
  ) || Math.max(1, Math.ceil(recording.seconds / 60));

/** A comma-separated field as a list. */
const listOf = (text: string) =>
  text
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

/** The day a recording was made, YYYY-MM-DD, in the phone's time zone. */
const dayOf = (at: number) => {
  const date = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

/** Where the choice to keep recordings in the binder is kept, as in the web app. */
const KEEP = "rapport.keep";

/**
 * Transcribe, after Stop or from a recording on the phone: the name, the binder, and
 * what the last recording in that binder had (its language, interviewer and terms) filled in.
 * Transcribe now puts it on its way; Keep on this phone for now leaves it waiting in Recordings.
 */
export function PhoneSend({
  recording,
  list,
  binder,
  binderName,
  details,
  onPickBinder,
  lastIn,
  onSend,
  onKeep,
  onUpgrade,
}: {
  recording: PhoneRecording;
  list: RecordingList | null;
  /** The binder it goes to: an id, or null for the default one. */
  binder: string | null;
  binderName: string;
  /** What it was sent with before, when it is sent again. */
  details?: SendDetails;
  onPickBinder: () => void;
  lastIn: (binder: string) => Promise<LastRecording>;
  onSend: (details: SendDetails) => void;
  onKeep: () => void;
  /** Free: Send opens the plans, as transcription comes with Plus and Pro. */
  onUpgrade: () => void;
}) {
  const [name, setName] = useState(details?.name ?? recording.name);
  const [speakers, setSpeakers] = useState(details?.speakers.join(", ") ?? "");
  const [terms, setTerms] = useState(details?.terms.join(", ") ?? "");
  // The spoken language, "" to have it found.
  const [language, setLanguage] = useState(details?.language ?? "");
  const [pickingLanguage, setPickingLanguage] = useState(false);
  const [keep, setKeep] = useState(
    () => details?.keep ?? localStorage.getItem(KEEP) !== "no",
  );
  // What the last recording in the binder filled in, to swap when another binder is picked.
  const filled = useRef<{ language: string; speakers: string; terms: string } | null>(
    null,
  );

  useEffect(() => {
    if (!binder) return;
    let live = true;
    lastIn(binder).then(
      (last) => {
        if (!live) return;
        const next = {
          language: last.language ?? "",
          speakers: last.interviewer ?? "",
          terms: last.terms.join(", "),
        };
        const before = filled.current;
        const swap = (current: string, field: keyof typeof next) =>
          current === "" || current === before?.[field] ? next[field] : current;
        setLanguage((current) => swap(current, "language"));
        setSpeakers((current) => swap(current, "speakers"));
        setTerms((current) => swap(current, "terms"));
        filled.current = next;
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [binder, lastIn]);

  const free = list !== null && list.minutes.limit <= 0;
  const needed = minutesOf(recording);
  const left = list ? Math.max(0, list.minutes.limit - list.minutes.used) : null;
  const noRoom = !free && left !== null && needed > left;
  const values = {
    needed: lengthOf(needed * 60),
    left: left ? lengthOf(left * 60) : t("0 min"),
  };
  const size = recording.parts.reduce((sum, part) => sum + part.size, 0);
  const marks = recording.marks.length;

  const send = () => {
    if (free) return onUpgrade();
    localStorage.setItem(KEEP, keep ? "yes" : "no");
    onSend({
      name: name.trim() || recording.name,
      binder,
      language: language || null,
      speakers: listOf(speakers),
      terms: listOf(terms),
      keep,
      recorded: dayOf(recording.started),
    });
  };

  return (
    <>
      <Sheet title={t("Transcribe")} onClose={onKeep}>
        <p className="rapport-send-sub">
          {[
            lengthOf(recording.seconds),
            sizeOf(size),
            marks ? tn(marks, "{count} mark", "{count} marks") : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <input
          className="phone-input rapport-send-name"
          value={name}
          maxLength={200}
          aria-label={t("Name")}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="phone-card rapport-send-card">
          <button type="button" className="rapport-send-row" onClick={onPickBinder}>
            <span>{t("Binder")}</span>
            <span className="rapport-send-value">
              {binderName}
              <ChevronDown aria-hidden />
            </span>
          </button>
          <button
            type="button"
            className="rapport-send-row"
            onClick={() => setPickingLanguage(true)}
          >
            <span>{t("Language")}</span>
            <span className="rapport-send-value">
              {language
                ? languageName(language, currentLanguage())
                : t("Find it for me")}
              <ChevronDown aria-hidden />
            </span>
          </button>
          <label className="rapport-send-row">
            <span>{t("Speakers")}</span>
            <input
              className="rapport-send-input"
              value={speakers}
              placeholder={t("You, P09")}
              onChange={(event) => setSpeakers(event.target.value)}
            />
          </label>
          <label className="rapport-send-row">
            <span>{t("Names and terms")}</span>
            <input
              className="rapport-send-input"
              value={terms}
              placeholder={t("Found for you")}
              onChange={(event) => setTerms(event.target.value)}
            />
          </label>
          <div className="rapport-send-row">
            <span className="rapport-send-keep">
              <span>{t("Keep the recording in the binder")}</span>
              <small>
                {keep
                  ? t("Listen back to it in Rapport and Binder. It uses your storage.")
                  : t("Only the transcript stays. The recording is deleted.")}
              </small>
            </span>
            <Switch
              checked={keep}
              onChange={setKeep}
              label={t("Keep the recording in the binder")}
            />
          </div>
        </div>
        <p className={noRoom ? "rapport-send-cost phone-problem" : "rapport-send-cost"}>
          {free
            ? t(
                "Transcription comes with Plus and Pro. Until then, it stays on this phone.",
              )
            : left === null
              ? null
              : noRoom
                ? list?.credits
                  ? t(
                      "This recording needs {needed}, and your AI credits have room for {left}.",
                      values,
                    )
                  : t(
                      "This recording needs {needed}, and this month has {left} left.",
                      values,
                    )
                : list?.credits
                  ? t("Uses {needed}. Your AI credits have room for {left}.", values)
                  : t("Uses {needed}. This month has {left} left.", values)}
        </p>
        <button
          type="button"
          className="phone-button phone-primary rapport-send-button"
          onClick={send}
          disabled={noRoom}
        >
          <FileText aria-hidden />
          {free ? t("See the plans") : t("Transcribe now")}
        </button>
        <button type="button" className="phone-button" onClick={onKeep}>
          {t("Keep on this phone for now")}
        </button>
      </Sheet>
      {pickingLanguage && (
        <LanguageSheet
          chosen={language}
          languages={SPOKEN_LANGUAGES}
          onPick={(code) => {
            setLanguage(code);
            setPickingLanguage(false);
          }}
          onClose={() => setPickingLanguage(false)}
        />
      )}
    </>
  );
}

/** The spoken language: found by the speech model, or one of those it knows. */
function LanguageSheet({
  chosen,
  languages,
  onPick,
  onClose,
}: {
  chosen: string;
  languages: readonly string[];
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  const options = [
    { code: "", name: t("Find it for me") },
    ...languages.map((code) => ({ code, name: languageName(code, currentLanguage()) })),
  ];
  return (
    <Sheet title={t("Language")} onClose={onClose}>
      <ul className="phone-list">
        {options.map((option) => (
          <li key={option.code}>
            <button
              type="button"
              className="phone-row"
              aria-pressed={option.code === chosen}
              onClick={() => onPick(option.code)}
            >
              <span className="flex-1">{option.name}</span>
              {option.code === chosen && (
                <Check className="size-5 text-tint-foreground" aria-hidden />
              )}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
