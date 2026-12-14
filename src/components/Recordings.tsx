import { useState, type ReactNode } from "react";
import { ExternalLink, Upload } from "lucide-react";
import { currentLanguage, t, tn } from "@scholarkit/i18n";
import { openContextMenu } from "@scholarkit/menu";
import {
  BUTTON,
  PRIMARY_BUTTON,
  messageOf,
} from "@scholarkit/editor/components/Dialog";
import { cn } from "@scholarkit/editor/lib/cn";
import { accountPage, projectPage } from "@scholarkit/account-menu/addresses";
import { toCheck, type Recording, type RecordingList } from "@/lib/server";
import { languageName, lengthOf } from "@/lib/format";
import { go, type View } from "@/lib/views";
import { WaveIcon } from "./Mark";
import { Header } from "./Header";
import type { Start } from "./NewRecording";
import { Illustration } from "@scholarkit/illustrations";

/** What Rapport takes, as the file picker and the drop area say. */
export const ACCEPT = "audio/*,video/*,.m4a,.mp3,.wav,.mp4,.ogg,.webm,.flac,.aac,.mov";

/** The recordings: every one, those to check, or one binder's, with the drop area above. */
export function Recordings({
  view,
  list,
  defaultBinder,
  binderName,
  menu,
  account,
  onStart,
  onRemove,
}: {
  view: View;
  list: RecordingList;
  /** The name of the binder new recordings go to; null until Rapport makes Transcriptions. */
  defaultBinder: string | null;
  binderName?: string;
  menu: ReactNode;
  account: ReactNode;
  onStart: (start: Start) => void;
  onRemove: (recording: Recording) => Promise<void>;
}) {
  const shown = list.recordings.filter((recording) =>
    view.kind === "to-check"
      ? toCheck(recording)
      : view.kind === "binder"
        ? recording.binder?.id === view.id
        : true,
  );
  const title =
    view.kind === "to-check"
      ? t("To check")
      : view.kind === "binder"
        ? (binderName ?? t("Binder"))
        : t("All recordings");
  const free = list.minutes.limit <= 0;

  return (
    <>
      <Header
        menu={menu}
        title={title}
        detail={tn(shown.length, "{count} recording", "{count} recordings")}
        account={account}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        {!list.on ? (
          <Notice>{t("Transcription isn't set up on this server.")}</Notice>
        ) : free ? (
          <PlusNeeded />
        ) : (
          view.kind !== "to-check" && <DropArea onStart={onStart} />
        )}
        {shown.length > 0 ? (
          <table className="mt-5 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 pl-2 font-normal">{t("Recording")}</th>
                <th className="hidden py-2 pr-3 font-normal md:table-cell">
                  {t("Length")}
                </th>
                <th className="hidden py-2 pr-3 font-normal lg:table-cell">
                  {t("Binder")}
                </th>
                <th className="py-2 pr-3 font-normal">{t("Status")}</th>
                <th className="py-2 pr-2">
                  <span className="sr-only">{t("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((recording) => (
                <Row key={recording.id} recording={recording} onRemove={onRemove} />
              ))}
            </tbody>
          </table>
        ) : (
          <div className="mt-10 flex flex-col items-center gap-3 text-center text-sm text-muted-foreground">
            <Illustration
              name={view.kind === "to-check" ? "plant" : "microphone"}
              width={160}
            />
            <p>
              {view.kind === "to-check"
                ? t(
                    "Nothing to check. New transcripts wait here until you mark them as checked.",
                  )
                : t("No recordings yet.")}
            </p>
          </div>
        )}
        {!free && list.on && view.kind === "all" && (
          <p className="mt-4 text-center text-xs text-muted-foreground">
            {defaultBinder
              ? t(
                  "New recordings go to your {binder} binder unless you pick another one.",
                  {
                    binder: defaultBinder,
                  },
                )
              : t(
                  "New recordings go to a Transcriptions binder that Rapport makes for you, unless you pick another one.",
                )}
          </p>
        )}
      </div>
    </>
  );
}

function Row({
  recording,
  onRemove,
}: {
  recording: Recording;
  onRemove: (recording: Recording) => Promise<void>;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const open = () => go({ kind: "recording", id: recording.id });
  const ready = recording.status === "done" || recording.status === "checked";
  const length = [
    lengthOf(recording.seconds),
    recording.language ? languageName(recording.language, currentLanguage()) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <tr
      className="border-b"
      onContextMenu={(event) =>
        openContextMenu(event, [
          ...(ready ? [{ label: t("Open"), onSelect: open }] : []),
          ...(recording.status === "checked" && recording.binder
            ? [
                {
                  label: t("Open in Binder"),
                  onSelect: () =>
                    window.open(
                      projectPage("binder", recording.binder!.id),
                      "_blank",
                      "noopener",
                    ),
                },
              ]
            : []),
          ...(recording.status === "failed"
            ? [
                {
                  label: t("Remove"),
                  destructive: true,
                  onSelect: () =>
                    void onRemove(recording).catch((error: unknown) =>
                      setProblem(messageOf(error)),
                    ),
                },
              ]
            : []),
        ])
      }
    >
      <td className="py-2.5 pr-3 pl-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <WaveIcon className="size-4 flex-none text-muted-foreground" />
          {ready ? (
            <a
              href={`/recordings/${encodeURIComponent(recording.id)}`}
              className="min-w-0 truncate font-medium hover:underline"
              onClick={(event) => {
                event.preventDefault();
                open();
              }}
            >
              {recording.name}
            </a>
          ) : (
            <span className="min-w-0 truncate font-medium">{recording.name}</span>
          )}
        </span>
        {problem && (
          <span className="mt-1 block text-xs text-destructive">{problem}</span>
        )}
      </td>
      <td className="hidden py-2.5 pr-3 whitespace-nowrap text-muted-foreground md:table-cell">
        {length}
      </td>
      <td className="hidden py-2.5 pr-3 lg:table-cell">
        {recording.binder && (
          <span className="flex min-w-0 items-center gap-2">
            <span className="binder-dot" aria-hidden />
            <span className="truncate">{recording.binder.name}</span>
          </span>
        )}
      </td>
      <td className="py-2.5 pr-3 whitespace-nowrap">
        <Status recording={recording} />
      </td>
      <td className="py-2 pr-2 text-right whitespace-nowrap">
        {recording.status === "done" && (
          <button type="button" className={BUTTON} onClick={open}>
            {t("Check")}
          </button>
        )}
        {recording.status === "checked" && recording.binder && (
          <a
            href={projectPage("binder", recording.binder.id)}
            target="_blank"
            rel="noopener"
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            {t("Open in Binder")}
          </a>
        )}
        {recording.status === "failed" && (
          <button
            type="button"
            className={BUTTON}
            onClick={() =>
              onRemove(recording).catch((error: unknown) =>
                setProblem(messageOf(error)),
              )
            }
          >
            {t("Remove")}
          </button>
        )}
      </td>
    </tr>
  );
}

function Status({ recording }: { recording: Recording }) {
  switch (recording.status) {
    case "transcribing":
    case "uploading":
      return (
        <span className="flex items-center gap-2 text-muted-foreground">
          {t("Transcribing")}
          <span className="busy-bar" aria-hidden />
        </span>
      );
    case "done":
      return (
        <span className="flex items-center gap-2 text-muted-foreground">
          <span className="status-dot bg-(--to-check)" aria-hidden />
          {t("To check")}
        </span>
      );
    case "checked":
      return (
        <span className="flex items-center gap-2 text-muted-foreground">
          <span className="status-dot bg-(--checked)" aria-hidden />
          {t("Checked")}
        </span>
      );
    default:
      return (
        <span className="flex items-center gap-2 text-destructive">
          <span className="status-dot bg-destructive" aria-hidden />
          {t("Couldn't transcribe")}
        </span>
      );
  }
}

/** The drop area: a recording dropped or picked opens New recording with it. */
function DropArea({ onStart }: { onStart: (start: Start) => void }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-xl border border-dashed px-6 py-7 text-center",
        over && "border-ring bg-tint-soft",
      )}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files[0];
        if (file) onStart({ mode: "upload", file });
      }}
    >
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        <Upload className="size-4" aria-hidden />
      </span>
      <p className="mt-3 text-sm font-medium">{t("Drop recordings here")}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("Audio or video up to 3 hours: .m4a, .mp3, .wav, .mp4.")}{" "}
        <label className="cursor-pointer text-tint-foreground hover:underline">
          {t("Choose a file")}
          <input
            type="file"
            accept={ACCEPT}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onStart({ mode: "upload", file });
            }}
          />
        </label>{" "}
        {t("or")}{" "}
        <button
          type="button"
          className="text-tint-foreground hover:underline"
          onClick={() => onStart({ mode: "record" })}
        >
          {t("record in the browser")}
        </button>
        .
      </p>
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
      {children}
    </p>
  );
}

/** Free has no transcription: what Plus and Pro give, and the way to them. */
function PlusNeeded() {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border bg-tint-soft px-5 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{t("Rapport comes with Plus and Pro")}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {t(
            "Plus and Pro transcribe hours of recordings each month, with the speakers found for you. Every transcript goes into a binder as an interview.",
          )}
        </p>
      </div>
      <a
        href={accountPage("/account#plan")}
        className={cn(PRIMARY_BUTTON, "inline-flex items-center")}
      >
        {t("See the plans")}
      </a>
    </div>
  );
}
