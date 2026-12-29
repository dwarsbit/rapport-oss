/**
 * Retractions and expressions of concern for the works in a project. The app
 * asks with the first characters of a hash of each DOI or PubMed ID. Many
 * papers share them, so the server can't tell which ones someone has; the app
 * picks its own from the answer.
 */

import type { AskNotices, CheckedWork, PaperNotice } from "./types";

/** As `NOTICE_PREFIX` and `NOTICE_PREFIXES` in @scholarkit/contracts. */
const PREFIX = 4;
const AT_ONCE = 2000;

/** A DOI as it is compared: without the address before it, in lower case. */
export const plainDoi = (doi: string) =>
  doi
    .trim()
    .replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "")
    .toLowerCase();

/** What a work is found by: its IDs, any of them empty. */
export type WorkIds = Pick<CheckedWork, "doi" | "pmid" | "arxiv">;

/** The arXiv ID without its version. */
const plainArxiv = (arxiv: string) =>
  arxiv
    .trim()
    .replace(/^arxiv:\s*/i, "")
    .replace(/v\d+$/i, "")
    .toLowerCase();

/** The names a work goes by in the list of notices. */
export function noticeKeys(work: WorkIds): string[] {
  const arxiv = plainArxiv(work.arxiv);
  const doi = plainDoi(work.doi) || (arxiv ? `10.48550/arxiv.${arxiv}` : "");
  const pmid = work.pmid.trim();
  return [
    ...(doi.startsWith("10.") ? [`doi:${doi}`] : []),
    ...(/^\d+$/.test(pmid) ? [`pmid:${pmid}`] : []),
  ];
}

async function prefixOf(key: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, PREFIX);
}

/** The notices of these keys: only theirs, whatever else the server's answer holds. */
export async function findNotices(
  keys: string[],
  ask: AskNotices,
): Promise<PaperNotice[]> {
  const wanted = new Set(keys);
  const prefixes = [...new Set(await Promise.all([...wanted].map(prefixOf)))];
  const found: PaperNotice[] = [];
  for (let at = 0; at < prefixes.length; at += AT_ONCE) {
    const answer = await ask(prefixes.slice(at, at + AT_ONCE));
    found.push(...answer.notices.filter((notice) => wanted.has(notice.key)));
  }
  return found;
}

/** The notice that counts for a work: a retraction before a concern. */
export function noticeOf(
  work: WorkIds,
  notices: ReadonlyMap<string, PaperNotice>,
): PaperNotice | null {
  const own = noticeKeys(work).flatMap((key) => notices.get(key) ?? []);
  return own.find((notice) => notice.kind === "retracted") ?? own[0] ?? null;
}

/** What “I know” is kept under: a later notice for the same paper shows again. */
export const knownKey = (notice: PaperNotice) =>
  `${notice.key}|${notice.kind}|${notice.date}`;

/**
 * New notices as the account's notifications take them (`notificationFiled` in the contracts),
 * with the title of the work each is about.
 */
export function noticesToFile(
  fresh: PaperNotice[],
  works: readonly (WorkIds & { title?: string })[],
) {
  return fresh.map((notice) => ({
    kind: "source_retracted" as const,
    key: knownKey(notice).slice(0, 300),
    notice:
      notice.kind === "retracted" ? ("retraction" as const) : ("concern" as const),
    title: works
      .find((work) => noticeKeys(work).includes(notice.key))
      ?.title?.slice(0, 300),
  }));
}
