/**
 * The reference check itself: every work with what was found about it, in
 * the groups the citation check has too. A page in Binder, a tab beside the
 * citations in Cursive and Polemic. It never changes a source by itself.
 */

import { t } from "@scholarkit/i18n";
import { useState, type ReactNode } from "react";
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
import { noticeKeys } from "./notices";
import type { CheckedWork } from "./types";
import type { Notices, WorkNotice } from "./use-notices";
import type { Versions } from "./use-versions";
import type { Proposal } from "./versions";

export type ReferenceGroup = "look" | "nothing" | "cant";

/** A work as the check shows it. */
export interface ReferenceRow {
  work: CheckedWork;
  group: ReferenceGroup;
  notice: WorkNotice | null;
  /** A missing DOI or a published version, to use or turn down. */
  proposal: Proposal | null;
}

/** What was found about each work, in the order the works came. */
export function referenceRows(
  works: CheckedWork[],
  notices: Notices,
  versions: Versions,
): ReferenceRow[] {
  return works.map((work) => {
    const notice = notices.of(work);
    const proposal = versions.of(work);
    return {
      work,
      notice,
      proposal,
      group:
        proposal || (notice && !notice.known)
          ? "look"
          : noticeKeys(work).length
            ? "nothing"
            : "cant",
    };
  });
}

export interface ReferenceCheckProps {
  rows: ReferenceRow[];
  notices: Notices;
  versions: Versions;
  /**
   * Puts a DOI, or the details of a published version, in the reference. Absent where the
   * references can't change.
   */
  onUse?: (uses: { work: CheckedWork; proposal: Proposal }[]) => void;
  /** Shows the work in the app: the item, or the entry in the list. */
  onOpenWork: (work: CheckedWork) => void;
  /** Opens an address, where links go through the app. */
  onOpen?: (url: string) => void;
}

export function ReferenceCheck({
  rows,
  notices,
  versions,
  onUse,
  onOpenWork,
  onOpen,
}: ReferenceCheckProps) {
  const [filter, setFilter] = useState<ReferenceGroup>("look");
  const inGroup = (group: ReferenceGroup) => rows.filter((row) => row.group === group);
  const look = inGroup("look");
  const shown = inGroup(filter);
  const filters: { id: ReferenceGroup; label: string }[] = [
    { id: "look", label: t("To look at") },
    { id: "nothing", label: t("Nothing found") },
    { id: "cant", label: t("Can't check") },
  ];

  const row = (entry: ReferenceRow, what: ReactNode, buttons: ReactNode) => (
    <li key={entry.work.id} className="reference-row">
      <div className="reference-text">
        <button
          type="button"
          className="reference-title"
          onClick={() => onOpenWork(entry.work)}
        >
          {entry.work.title || t("Untitled")}
        </button>
        {entry.work.about && <p className="reference-about">{entry.work.about}</p>}
        {what}
      </div>
      <div className="reference-buttons">{buttons}</div>
    </li>
  );

  const noticeRow = (entry: ReferenceRow & { notice: WorkNotice }) => {
    return row(
      entry,
      <p className="reference-what">{noticeText(entry.notice)}</p>,
      <NoticeButtons notice={entry.notice} notices={notices} onOpen={onOpen} />,
    );
  };

  type WithProposal = ReferenceRow & { proposal: Proposal };
  const proposalRow = (entry: WithProposal) => {
    const { work, proposal } = entry;
    return row(
      entry,
      <ProposalText work={work} proposal={proposal} />,
      onUse && (
        <ProposalButtons
          work={work}
          proposal={proposal}
          versions={versions}
          onUse={() => onUse([{ work, proposal }])}
        />
      ),
    );
  };
  const proposed = (kind: Proposal["kind"]) =>
    look.filter((entry): entry is WithProposal => entry.proposal?.kind === kind);

  const withNotice = (entries: ReferenceRow[]) =>
    entries.filter((entry): entry is ReferenceRow & { notice: WorkNotice } =>
      Boolean(entry.notice),
    );
  const group = (key: string, head: ReactNode, children: ReactNode[]) =>
    children.length > 0 && (
      <section key={key} className="reference-group">
        <div className="reference-group-head">{head}</div>
        <ul className="reference-rows">{children}</ul>
      </section>
    );

  return (
    <div className="reference-check">
      <div className="reference-top">
        <div className="citation-filters" role="tablist" aria-label={t("Show")}>
          {filters.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              className="citation-filter"
              aria-selected={filter === id}
              onClick={() => setFilter(id)}
            >
              {label}
              <b>{inGroup(id).length}</b>
            </button>
          ))}
        </div>
        <span className="assistant-grow" />
        {notices.at > 0 && (
          <span className="assistant-muted">
            {t("Checked {time}", { time: timeText(notices.at) })}
          </span>
        )}
      </div>

      <LookUp versions={versions} />

      {filter === "look" && (
        <>
          {(["retracted", "concern"] as const).map((kind) =>
            group(
              kind,
              <NoticePill notice={{ kind }} />,
              withNotice(look)
                .filter((entry) => entry.notice.notice.kind === kind)
                // A retracted preprint can have a published version too: that has its own row.
                .filter((entry) => !entry.notice.known)
                .map(noticeRow),
            ),
          )}
          {group(
            "published",
            <ProposalPill kind="published" />,
            proposed("published").map(proposalRow),
          )}
          {group(
            "doi",
            <>
              <ProposalPill kind="doi" />
              <span className="assistant-grow" />
              {onUse && proposed("doi").length > 1 && (
                <button
                  type="button"
                  className="assistant-button"
                  onClick={() => onUse(proposed("doi"))}
                >
                  {t("Add all {count}", { count: proposed("doi").length })}
                </button>
              )}
            </>,
            proposed("doi").map(proposalRow),
          )}
          {!look.length && (
            <p className="citation-none">
              {notices.at
                ? t("Nothing to look at. None of these works is marked as retracted.")
                : t("These works haven't been checked yet.")}
            </p>
          )}
        </>
      )}
      {filter === "nothing" &&
        (shown.length ? (
          <section className="reference-group">
            <ul className="reference-rows">
              {shown.map((entry) =>
                entry.notice
                  ? noticeRow({ ...entry, notice: entry.notice })
                  : row(entry, null, null),
              )}
            </ul>
          </section>
        ) : (
          <p className="citation-none">{t("No works here.")}</p>
        ))}
      {filter === "cant" &&
        (shown.length ? (
          <>
            <p className="citation-none">
              {t(
                "These works have no DOI, PubMed ID or arXiv ID, so we can't tell whether they were retracted.",
              )}
            </p>
            <section className="reference-group">
              <ul className="reference-rows">
                {shown.map((entry) => row(entry, null, null))}
              </ul>
            </section>
          </>
        ) : (
          <p className="citation-none">{t("No works here.")}</p>
        ))}
      <p className="reference-foot">
        {t("Retractions come from Retraction Watch. This check doesn't use AI.")}
      </p>
    </div>
  );
}
