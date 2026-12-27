/** What a retraction or an expression of concern looks like, in every app. */

import { formatDate, t } from "@scholarkit/i18n";
import { Icon } from "../icons";
import type { PaperNotice } from "./types";

export const noticeLabel = (notice: Pick<PaperNotice, "kind">) =>
  notice.kind === "retracted" ? t("Retracted") : t("Expression of concern");

/** "September 13, 2021", whatever the time zone. */
export const formatNoticeDay = (date: string) =>
  formatDate(new Date(`${date}T12:00:00Z`), {
    dateStyle: "long",
    timeZone: "UTC",
  });

/** The sentence at the top of a retracted paper. */
export function noticeSentence(notice: PaperNotice): string {
  if (notice.kind === "retracted")
    return notice.date
      ? t("This paper was retracted on {date}.", { date: formatNoticeDay(notice.date) })
      : t("This paper was retracted.");
  return notice.date
    ? t("The journal published an expression of concern on {date}.", {
        date: formatNoticeDay(notice.date),
      })
    : t("The journal published an expression of concern.");
}

/** "Reasons given: investigation by third party, unreliable data." Empty when none are known. */
export function reasonsSentence(notice: PaperNotice): string {
  if (!notice.reasons.length) return "";
  const reasons = notice.reasons.map((reason, at) =>
    // "DOI not registered" keeps its capitals.
    at === 0 || /^.[A-Z]/.test(reason)
      ? reason
      : reason.charAt(0).toLowerCase() + reason.slice(1),
  );
  return t("Reasons given: {reasons}.", { reasons: reasons.join(", ") });
}

/** The label a paper wears in a list, and in a menu that cites it. */
export function NoticePill({ notice }: { notice: Pick<PaperNotice, "kind"> }) {
  const bad = notice.kind === "retracted";
  return (
    <span className="citation-pill" data-tone={bad ? "bad" : "warn"}>
      <Icon name={bad ? "circle-x" : "circle-alert"} size={12} />
      {noticeLabel(notice)}
    </span>
  );
}

/** The notice above a paper: what happened, why, and where to read it. */
export function NoticeBanner({
  notice,
  onKnown,
  onOpen,
}: {
  notice: PaperNotice;
  /** Stops marking the paper. */
  onKnown?: () => void;
  /** Opens the notice, where links go through the app. */
  onOpen?: (url: string) => void;
}) {
  const bad = notice.kind === "retracted";
  const reasons = reasonsSentence(notice);
  return (
    <section
      className="notice-banner"
      data-tone={bad ? "bad" : "warn"}
      aria-label={noticeLabel(notice)}
    >
      <Icon name={bad ? "circle-x" : "circle-alert"} size={16} />
      <div className="notice-text">
        <p className="notice-what">{noticeSentence(notice)}</p>
        {reasons && <p>{reasons}</p>}
        <p className="notice-foot">
          {notice.notice && <NoticeLink notice={notice} onOpen={onOpen} />}
          {onKnown && (
            <button type="button" className="citation-link" onClick={onKnown}>
              {t("I know, stop marking it")}
            </button>
          )}
          <span className="assistant-grow" />
          <span className="assistant-muted">
            {t("Source: {name}", { name: "Retraction Watch" })}
          </span>
        </p>
      </div>
    </section>
  );
}

export function NoticeLink({
  notice,
  onOpen,
}: {
  notice: PaperNotice;
  onOpen?: (url: string) => void;
}) {
  return (
    <a
      className="citation-link"
      href={notice.notice}
      target="_blank"
      rel="noreferrer"
      onClick={
        onOpen &&
        ((event) => {
          event.preventDefault();
          onOpen(notice.notice);
        })
      }
    >
      <Icon name="external-link" size={12} />
      {t("Read the notice")}
    </a>
  );
}
