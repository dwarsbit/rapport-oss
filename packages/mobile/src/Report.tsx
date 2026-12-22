import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight, Copy, Flag, LogOut } from "lucide-react";
import type {
  ANSWER_REPORT_REASONS,
  PROJECT_REPORT_REASONS,
} from "@scholarkit/contracts";
import type { AccountServer } from "@scholarkit/editor/lib/account";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import { t } from "@scholarkit/i18n";
import { Sheet } from "./Sheet";

type AnswerReason = (typeof ANSWER_REPORT_REASONS)[number];
type ProjectReason = (typeof PROJECT_REPORT_REASONS)[number];

/** What the person says is wrong, from the report sheet. */
export interface Report<Reason extends string = string> {
  reason: Reason;
  details: string;
}

/** The longest question and answer the server takes (contracts, ANSWER_REPORT_…_MAX). */
const QUESTION_MAX = 10_000;
const ANSWER_MAX = 50_000;

const answerReasons = (): Array<{ id: AnswerReason; label: string }> => [
  { id: "harmful", label: t("Offensive or harmful") },
  { id: "wrong", label: t("Wrong or made up") },
  { id: "other", label: t("Something else") },
];

const projectReasons = (): Array<{ id: ProjectReason; label: string }> => [
  { id: "harmful", label: t("Offensive or harmful") },
  { id: "spam", label: t("Spam or a scam") },
  { id: "illegal", label: t("Illegal content") },
  { id: "copyright", label: t("Someone else's work") },
  { id: "other", label: t("Something else") },
];

/** Asks what is wrong and sends it, without leaving the app. */
export function ReportSheet<Reason extends string>({
  title,
  reasons,
  note,
  onSend,
  onClose,
}: {
  title: string;
  reasons: Array<{ id: Reason; label: string }>;
  /** What we get with the report. */
  note: string;
  onSend: (report: Report<Reason>) => Promise<void>;
  onClose: () => void;
}) {
  const name = useId();
  const [reason, setReason] = useState<Reason | null>(null);
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"open" | "sending" | "sent">("open");
  const [problem, setProblem] = useState<string | null>(null);

  if (state === "sent")
    return (
      <Sheet title={t("Report sent")} closeLabel={t("Close")} onClose={onClose}>
        <p className="phone-sheet-sub" role="status">
          {t("Thanks for telling us. A person looks at every report.")}
        </p>
      </Sheet>
    );
  return (
    <Sheet title={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!reason || state !== "open") return;
          setState("sending");
          setProblem(null);
          onSend({ reason, details: details.trim() }).then(
            () => setState("sent"),
            (error: unknown) => {
              setProblem(messageOf(error));
              setState("open");
            },
          );
        }}
      >
        <fieldset className="phone-list phone-reasons">
          <legend className="sr-only">{t("What is wrong?")}</legend>
          {reasons.map((option) => (
            <label key={option.id} className="phone-row">
              <input
                type="radio"
                name={name}
                value={option.id}
                checked={reason === option.id}
                onChange={() => setReason(option.id)}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
        <label className="phone-field">
          <span className="phone-field-label">{t("Details (optional)")}</span>
          <textarea
            className="phone-input phone-textarea"
            rows={3}
            maxLength={5000}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
          />
        </label>
        <p className="phone-fine">{note}</p>
        {problem && (
          <p className="phone-problem mt-3" role="alert">
            {problem}
          </p>
        )}
        <button
          type="submit"
          className="phone-button phone-primary"
          disabled={!reason || state === "sending"}
        >
          {state === "sending" ? t("Sending…") : t("Send report")}
        </button>
      </form>
    </Sheet>
  );
}

/** Copy and Report under an answer of the assistant, on the phone. */
export function AnswerFoot({
  app,
  question,
  answer,
  server,
}: {
  app: "binder" | "cursive";
  question: string;
  answer: string;
  server: Pick<AccountServer, "report">;
}) {
  const [reporting, setReporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="phone-answer-foot">
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard?.writeText(answer).then(
            () => {
              setCopied(true);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => setCopied(false), 2000);
            },
            () => {},
          )
        }
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied ? t("Copied") : t("Copy")}
      </button>
      <button type="button" onClick={() => setReporting(true)}>
        <Flag aria-hidden />
        {t("Report")}
      </button>
      {reporting &&
        // Over the tabs and the composer, outside the conversation screen readers follow.
        createPortal(
          <ReportSheet
            title={t("Report this answer")}
            reasons={answerReasons()}
            note={t(
              "We get your question, this answer and what you write here. Nothing else is sent.",
            )}
            onSend={(report) =>
              server.report({
                about: "answer",
                app,
                ...report,
                question: question.slice(0, QUESTION_MAX),
                answer: answer.slice(0, ANSWER_MAX),
              })
            }
            onClose={() => setReporting(false)}
          />,
          document.body,
        )}
    </div>
  );
}

/** A project someone else shared with the account, and what the person can do about it. */
export interface SharedProject {
  /** The owner's name. */
  by: string;
  /** Leaves the project; absent when a team shares it, which the person leaves instead. */
  leave?: () => Promise<void>;
  report: (report: Report) => Promise<void>;
}

/** Leave and Report in the sheet of a project someone shared, with the sheets they open. */
export function SharedActions({
  shared,
  words,
}: {
  shared: SharedProject;
  words: {
    /** "Leave this binder" */
    leave: string;
    /** "Leave “Thesis”?" */
    leaveTitle: string;
    /** What leaving does. */
    leaveText: string;
    /** "Report this binder" */
    report: string;
  };
}) {
  const [open, setOpen] = useState<"leave" | "report" | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const close = () => {
    setOpen(null);
    setProblem(null);
  };
  return (
    <>
      <h3 className="phone-section">{t("Shared by {name}", { name: shared.by })}</h3>
      <ul className="phone-list">
        {shared.leave && (
          <li>
            <button
              type="button"
              className="phone-row"
              onClick={() => setOpen("leave")}
            >
              <LogOut className="size-5 text-muted-foreground" aria-hidden />
              <span className="flex-1">{words.leave}</span>
              <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
            </button>
          </li>
        )}
        <li>
          <button type="button" className="phone-row" onClick={() => setOpen("report")}>
            <Flag className="size-5 text-muted-foreground" aria-hidden />
            <span className="flex-1">{words.report}</span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </button>
        </li>
      </ul>
      {open === "report" &&
        createPortal(
          <ReportSheet
            title={words.report}
            reasons={projectReasons()}
            note={t(
              "We get its name, who owns it and what you write here. The owner isn't told who reported it.",
            )}
            onSend={shared.report}
            onClose={close}
          />,
          document.body,
        )}
      {open === "leave" &&
        createPortal(
          <Sheet title={words.leaveTitle} onClose={close}>
            <p className="phone-sheet-sub">{words.leaveText}</p>
            {problem && (
              <p className="phone-problem" role="alert">
                {problem}
              </p>
            )}
            <button
              type="button"
              className="phone-button phone-danger"
              disabled={leaving}
              onClick={() => {
                setLeaving(true);
                setProblem(null);
                shared.leave!().catch((error: unknown) => {
                  setProblem(messageOf(error));
                  setLeaving(false);
                });
              }}
            >
              {leaving ? t("Leaving…") : words.leave}
            </button>
          </Sheet>,
          document.body,
        )}
    </>
  );
}
