/** What the reference check says about a work, as its page and its tab both show it. */

import { formatDate, t, tn } from "@scholarkit/i18n";
import { Icon } from "../icons";
import { noticeSentence, reasonsSentence } from "./NoticeParts";
import type { CheckedWork, FoundVersion } from "./types";
import type { Notices, WorkNotice } from "./use-notices";
import type { Versions } from "./use-versions";
import type { Proposal } from "./versions";

/** Where a work appeared, on one line: "Econometrica 90(1), 81–116". */
export const placeOf = (work: FoundVersion) =>
  [
    [work.container, work.volume && `${work.volume}${work.issue && `(${work.issue})`}`]
      .filter(Boolean)
      .join(" "),
    work.pages.replace(/(\d)-(?=\d)/g, "$1–"),
    !work.container && work.publisher,
  ]
    .filter(Boolean)
    .join(", ");

/** When it ran: the time, with the day when that wasn't in the last hours. */
export const timeText = (at: number) =>
  formatDate(new Date(at), {
    hour: "numeric",
    minute: "2-digit",
    ...(Date.now() - at > 20 * 3_600_000 ? { day: "numeric", month: "short" } : {}),
  });

/** Why a paper is marked. */
export const noticeText = ({ notice }: WorkNotice) =>
  [noticeSentence(notice), reasonsSentence(notice)].filter(Boolean).join(" ");

export function NoticeButtons({
  notice: { notice, known },
  notices,
  onOpen,
}: {
  notice: WorkNotice;
  notices: Notices;
  onOpen?: (url: string) => void;
}) {
  return (
    <>
      {notice.notice && (
        <a
          className="assistant-button"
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
          <Icon name="external-link" size={14} />
          {t("Read the notice")}
        </a>
      )}
      <button
        type="button"
        className="assistant-button"
        data-variant="ghost"
        onClick={() => notices.setKnown(notice, !known)}
      >
        {known ? t("Mark it again") : t("I know")}
      </button>
    </>
  );
}

export function ProposalPill({ kind }: Pick<Proposal, "kind">) {
  return kind === "published" ? (
    <span className="citation-pill" data-tone="tint">
      <Icon name="book-check" size={12} />
      {t("Published since")}
    </span>
  ) : (
    <span className="citation-pill" data-tone="gray">
      <Icon name="link" size={12} />
      {t("DOI found")}
    </span>
  );
}

/** What was found: a DOI and where it leads, or the preprint beside its published version. */
export function ProposalText({
  work,
  proposal: { kind, version },
}: {
  work: CheckedWork;
  proposal: Proposal;
}) {
  if (kind === "doi")
    return (
      <p className="reference-what">
        <span className="reference-doi">{version.doi}</span>
        <br />
        {[placeOf(version), version.year].filter(Boolean).join(" · ")}
      </p>
    );
  const compared: [string, string, string][] = [
    [t("Published in"), work.container, placeOf(version)],
    [t("Year"), work.year, version.year],
    [t("DOI"), work.doi || (work.arxiv && `arXiv:${work.arxiv}`), version.doi],
  ];
  return (
    <table className="reference-compare">
      <thead>
        <tr>
          <td />
          <th scope="col">{t("Now")}</th>
          <th scope="col">{t("Published version")}</th>
        </tr>
      </thead>
      <tbody>
        {compared.map(([label, now, then]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{now || "–"}</td>
            <td>
              <ins>{then || "–"}</ins>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ProposalButtons({
  work,
  proposal,
  versions,
  onUse,
}: {
  work: CheckedWork;
  proposal: Proposal;
  versions: Versions;
  onUse: () => void;
}) {
  const { kind } = proposal;
  return (
    <>
      <button
        type="button"
        className="assistant-button"
        data-variant={kind === "published" ? "primary" : undefined}
        onClick={onUse}
      >
        {kind === "doi" ? (
          <>
            <Icon name="plus" size={14} />
            {t("Add DOI")}
          </>
        ) : (
          t("Use published version")
        )}
      </button>
      <button
        type="button"
        className="assistant-button"
        data-variant="ghost"
        onClick={() => versions.turnDown(work, proposal)}
      >
        {kind === "doi" ? t("Not this one") : t("Keep preprint")}
      </button>
    </>
  );
}

/** Offers to look for what is missing, and says how far it is. */
export function LookUp({ versions }: { versions: Versions }) {
  const { open, running, problem, nothing } = versions;
  if (!versions.look || (!open.length && !running && !problem && !nothing)) return null;
  return (
    <div className="reference-look" role="status">
      <div className="reference-look-line">
        <Icon
          name={running ? "loader-circle" : "text-search"}
          size={16}
          className={running ? "assistant-spin" : undefined}
        />
        <span className="assistant-grow">
          {running
            ? t(
                "Looked up {done} of {total}. This takes a few seconds for each work.",
                {
                  done: running.done,
                  total: running.total,
                },
              )
            : problem && "message" in problem
              ? `${t("The search stopped.")} ${problem.message}`
              : problem
                ? tn(
                    problem.failed,
                    "The sources didn't answer for {count} work. Try it again later.",
                    "The sources didn't answer for {count} works. Try them again later.",
                  )
                : !open.length
                  ? t("Nothing found: no DOI and no published version.")
                  : tn(
                      open.length,
                      "{count} work has no DOI or is a preprint. We can look for its DOI or published version.",
                      "{count} works have no DOI or are preprints. We can look for their DOI or published version.",
                    )}
        </span>
        {running ? (
          <button
            type="button"
            className="assistant-button"
            data-variant="ghost"
            onClick={versions.stop}
          >
            {t("Stop")}
          </button>
        ) : (
          open.length > 0 && (
            <button type="button" className="assistant-button" onClick={versions.look}>
              {problem
                ? t("Try again")
                : open.length === 1
                  ? t("Look it up")
                  : t("Look them up")}
            </button>
          )
        )}
      </div>
      {running && (
        <div className="citation-progress">
          <i style={{ width: `${(running.done / running.total) * 100}%` }} />
        </div>
      )}
    </div>
  );
}
