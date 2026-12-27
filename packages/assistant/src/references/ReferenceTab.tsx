/**
 * The reference check beside a draft: the References tab of Cursive's and
 * Polemic's Check panel. One card for each thing found, and the citations of
 * a retracted paper marked in the text.
 */

import { t, tn } from "@scholarkit/i18n";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { CitationMark, CitationPanelProps } from "../citations/CitationPanel";
import type { Cited } from "../citations/types";
import { Icon } from "../icons";
import {
  LookUp,
  NoticeButtons,
  noticeText,
  ProposalButtons,
  ProposalPill,
  ProposalText,
  timeText,
} from "./findings";
import { NoticePill } from "./NoticeParts";
import type { ReferenceGroup, ReferenceRow } from "./ReferenceCheck";
import type { CheckedWork } from "./types";
import type { Notices, WorkNotice } from "./use-notices";
import type { Versions } from "./use-versions";
import type { Proposal } from "./versions";

export interface ReferenceTabProps {
  rows: ReferenceRow[];
  /** Where they are, after the count: "on this page", "in references.bib". */
  where: string;
  scope?: CitationPanelProps["scope"];
  notices: Notices;
  versions: Versions;
  signedIn: boolean;
  /** The citations of a work in the text, to count and to mark. */
  citations: (work: CheckedWork) => Cited[];
  /**
   * Puts a DOI, or the details of a published version, in the references. Rejects with why it
   * can't. Absent where the text can't change.
   */
  onUse?: (uses: { work: CheckedWork; proposal: Proposal }[]) => Promise<void>;
  /** Shows a work in the draft: where it is cited, or its entry. */
  onShow: (work: CheckedWork) => void;
  /** What a published version changes, where the app shows that its own way. */
  changes?: (work: CheckedWork, proposal: Proposal) => ReactNode;
  /** Opens an address, where links go through the app. */
  onOpen?: (url: string) => void;
}

/** One card: a notice about a work, or something to add to its reference. */
type Finding = { id: string; work: CheckedWork } & (
  { notice: WorkNotice; proposal?: never } | { proposal: Proposal; notice?: never }
);

/** How many works a person should look at, for the tab and the button that opens it. */
export const toLookAt = (rows: ReferenceRow[]) =>
  rows.filter((row) => row.group === "look").length;

/** What to look at first: retractions, then concerns, published versions and DOIs. */
function findingsOf(rows: ReferenceRow[]): Finding[] {
  const rank = ({ notice, proposal }: Finding) =>
    notice
      ? notice.notice.kind === "retracted"
        ? 0
        : 1
      : proposal.kind === "published"
        ? 2
        : 3;
  return rows
    .flatMap(({ work, notice, proposal }): Finding[] => [
      ...(notice && !notice.known ? [{ id: `notice:${work.id}`, work, notice }] : []),
      ...(proposal ? [{ id: `proposal:${work.id}`, work, proposal }] : []),
    ])
    .sort((a, b) => rank(a) - rank(b));
}

const labelOf = (work: CheckedWork) =>
  work.label ?? [work.author, work.year].filter(Boolean).join(" ");

/** An open card shows its buttons, also when it was low in the list. */
const intoView = (card: HTMLElement | null) =>
  card?.scrollIntoView?.({ block: "nearest" });

export function ReferenceTab({
  rows,
  notices,
  versions,
  citations,
  onUse,
  onMarks,
  ...props
}: ReferenceTabProps & { onMarks?: (marks: CitationMark[]) => void }) {
  const [filter, setFilter] = useState<ReferenceGroup>("look");
  const [open, setOpen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const findings = useMemo(() => findingsOf(rows), [rows]);
  const inGroup = (group: ReferenceGroup) => rows.filter((row) => row.group === group);
  const dois = findings.flatMap(({ work, proposal }) =>
    proposal?.kind === "doi" ? [{ work, proposal }] : [],
  );

  // A retracted paper is marked where the text cites it; anything else only while its card is
  // open.
  useEffect(() => {
    onMarks?.(
      findings.flatMap(({ id, work, notice }) =>
        notice || id === open
          ? citations(work).map((cited) => ({
              cited,
              tone: !notice
                ? ("gray" as const)
                : notice.notice.kind === "retracted"
                  ? ("bad" as const)
                  : ("warn" as const),
              selected: id === open,
              alone: true,
            }))
          : [],
      ),
    );
  }, [findings, citations, open, onMarks]);
  useEffect(() => () => onMarks?.([]), []); // eslint-disable-line react-hooks/exhaustive-deps

  const use = (uses: { work: CheckedWork; proposal: Proposal }[]) => {
    setProblem(null);
    onUse?.(uses).catch((error: unknown) =>
      setProblem(
        error instanceof Error && error.message ? error.message : t("Try again."),
      ),
    );
  };
  const toggle = (finding: Finding) => {
    setProblem(null);
    setOpen(open === finding.id ? null : finding.id);
    if (open !== finding.id) props.onShow(finding.work);
  };

  const card = (finding: Finding) => {
    const { id, work, notice, proposal } = finding;
    const isOpen = open === id;
    const times = citations(work).length;
    return (
      <div
        key={id}
        ref={isOpen ? intoView : undefined}
        className="citation-card"
        data-open={isOpen || undefined}
      >
        <button
          type="button"
          className="citation-card-top"
          aria-expanded={isOpen}
          onClick={() => toggle(finding)}
        >
          {notice ? (
            <NoticePill notice={notice.notice} />
          ) : (
            <ProposalPill kind={proposal.kind} />
          )}
          <span className="assistant-grow" />
          <span className="citation-where">{labelOf(work)}</span>
          <Icon name={isOpen ? "chevron-up" : "chevron-down"} size={14} />
        </button>
        <button
          type="button"
          className="citation-excerpt"
          onClick={() => toggle(finding)}
        >
          {work.title || t("Untitled")}
        </button>
        {isOpen && (
          <>
            <div className="citation-section">
              {notice ? (
                <div className="citation-why">
                  {noticeText(notice)}{" "}
                  {times
                    ? tn(times, "You cite it once.", "You cite it {count} times.")
                    : t("You don't cite it.")}
                </div>
              ) : (
                (proposal.kind === "published" && props.changes?.(work, proposal)) || (
                  <ProposalText work={work} proposal={proposal} />
                )
              )}
            </div>
            {problem && (
              <div className="citation-section">
                <div className="citation-why" data-tone="bad">
                  {t("That didn't work.")} {problem}
                </div>
              </div>
            )}
            {(notice || onUse) && (
              <div className="citation-card-foot">
                {notice ? (
                  <NoticeButtons
                    notice={notice}
                    notices={notices}
                    onOpen={props.onOpen}
                  />
                ) : (
                  <ProposalButtons
                    work={work}
                    proposal={proposal}
                    versions={versions}
                    onUse={() => use([{ work, proposal }])}
                  />
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const others = inGroup(filter);
  const filters: { id: ReferenceGroup; label: string }[] = [
    { id: "look", label: t("To look at") },
    { id: "nothing", label: t("Nothing found") },
    { id: "cant", label: t("Can't check") },
  ];

  return (
    <>
      <div className="citation-summary reference-check">
        <div className="citation-summary-line">
          <span>
            {tn(rows.length, "{count} work", "{count} works")} {props.where}
          </span>
          <span className="assistant-grow" />
          {notices.at > 0 && (
            <span className="assistant-muted">
              {t("Checked {time}", { time: timeText(notices.at) })}
            </span>
          )}
        </div>
        {props.scope && (
          <div
            role="radiogroup"
            aria-label={t("What to check")}
            className="assistant-segmented reference-scope"
          >
            {props.scope.options.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={option.id === props.scope?.value}
                onClick={() => props.scope?.onChange(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
        <div className="citation-filters" role="tablist" aria-label={t("Show")}>
          {filters.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              className="citation-filter"
              aria-selected={filter === id}
              onClick={() => {
                setOpen(null);
                setFilter(id);
              }}
            >
              {label}
              <b>{inGroup(id).length}</b>
            </button>
          ))}
        </div>
        <LookUp versions={versions} />
      </div>
      <div className="citation-list reference-check">
        {!props.signedIn && (
          <div className="citation-why">
            {t("Sign in to your Scholarkit account to check your references.")}
          </div>
        )}
        {filter === "look" ? (
          <>
            {onUse && dois.length > 1 && (
              <div className="reference-all">
                <span className="assistant-muted">
                  {t("{count} DOIs found", { count: dois.length })}
                </span>
                <span className="assistant-grow" />
                <button
                  type="button"
                  className="assistant-button"
                  onClick={() => use(dois)}
                >
                  {t("Add all {count}", { count: dois.length })}
                </button>
              </div>
            )}
            {problem && !open && (
              <div className="citation-why" data-tone="bad">
                {t("That didn't work.")} {problem}
              </div>
            )}
            {findings.map(card)}
            {!findings.length && props.signedIn && (
              <p className="citation-none">
                {!rows.length
                  ? t("No references yet.")
                  : notices.at
                    ? t(
                        "Nothing to look at. None of these works is marked as retracted.",
                      )
                    : t("These works haven't been checked yet.")}
              </p>
            )}
          </>
        ) : (
          <>
            {filter === "cant" && others.length > 0 && (
              <p className="citation-none">
                {t(
                  "These works have no DOI, PubMed ID or arXiv ID, so we can't tell whether they were retracted.",
                )}
              </p>
            )}
            {others.length > 0 ? (
              <ul className="reference-rows">
                {others.map(({ work, notice }) => (
                  <li key={work.id} className="reference-row">
                    <div className="reference-text">
                      <button
                        type="button"
                        className="reference-title"
                        onClick={() => props.onShow(work)}
                      >
                        {work.title || t("Untitled")}
                      </button>
                      <p className="reference-about">{work.about || labelOf(work)}</p>
                      {notice && <p className="reference-what">{noticeText(notice)}</p>}
                    </div>
                    <div className="reference-buttons">
                      {notice && (
                        <NoticeButtons
                          notice={notice}
                          notices={notices}
                          onOpen={props.onOpen}
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="citation-none">{t("No works here.")}</p>
            )}
          </>
        )}
      </div>
      <div className="citation-foot">
        <span className="citation-foot-line">
          <Icon name="info" size={12} />
          {t("No AI is used. Only you change your references.")}
        </span>
      </div>
    </>
  );
}
