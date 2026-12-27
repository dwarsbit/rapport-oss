/**
 * What a reference may lack: a DOI, or for a preprint the version published
 * since. Which works to ask about, and what the answers say.
 */

import { plainDoi } from "./notices";
import type { KeptReferences } from "./store";
import type {
  AskReferences,
  CheckedWork,
  FoundVersion,
  ReferencesQuestion,
} from "./types";

/** As `REFERENCES_AT_ONCE` in @scholarkit/contracts. */
export const AT_ONCE = 4;
/** A preprint may be published later: what wasn't found is asked again after this long. */
const ASK_AGAIN_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

/** DOIs that preprint servers give out: arXiv, bioRxiv and medRxiv, SSRN, NBER, OSF and others. */
const PREPRINT_DOI = new RegExp(
  `^(?:${[
    "10\\.48550/arxiv\\.",
    "10\\.1101/(?:\\d{4}\\.\\d\\d\\.\\d\\d\\.)?\\d{6,8}(?:v\\d+)?$",
    "10\\.64898/",
    "10\\.2139/ssrn\\.",
    "10\\.3386/w\\d",
    "10\\.21203/rs\\.",
    "10\\.312\\d\\d/osf\\.io/",
    "10\\.35542/osf\\.io/",
    "10\\.26434/chemrxiv",
    "10\\.20944/preprints",
    "10\\.36227/techrxiv",
    "10\\.22541/",
    "10\\.1002/essoar\\.",
    "10\\.32942/",
  ].join("|")})`,
);
const PREPRINT_PLACE =
  /\b(?:\w*rxiv|ssrn|preprints?|working papers?|discussion papers?)\b/i;

/** A version from before a journal, conference or publisher took it. */
export function isPreprint(work: CheckedWork): boolean {
  const doi = plainDoi(work.doi);
  if (doi) return PREPRINT_DOI.test(doi);
  return Boolean(work.arxiv.trim()) || PREPRINT_PLACE.test(work.container);
}

export type Lacks = "doi" | "published";

/** What to look for; null when the reference is complete, or never has a DOI. */
export function lacks(work: CheckedWork): Lacks | null {
  if (!work.title.trim()) return null;
  if (isPreprint(work)) return "published";
  return work.kind && !plainDoi(work.doi) ? "doi" : null;
}

function questionFor(
  work: CheckedWork,
  ask: Lacks,
): ReferencesQuestion["works"][number] {
  const doi =
    plainDoi(work.doi) ||
    (work.arxiv.trim()
      ? `10.48550/arXiv.${work.arxiv
          .trim()
          .replace(/^arxiv:\s*/i, "")
          .replace(/v\d+$/i, "")}`
      : "");
  return {
    id: work.id.slice(0, 300),
    ask,
    // A preprint kept as a report or a page may well come out as an article or a chapter.
    ...(ask === "doi" && work.kind ? { type: work.kind } : {}),
    title: work.title.trim().slice(0, 500),
    author: work.author.trim().slice(0, 200),
    year: work.year.trim().slice(0, 20),
    ...(work.container.trim()
      ? { container: work.container.trim().slice(0, 500) }
      : {}),
    ...(ask === "published" && doi ? { doi } : {}),
  };
}

/** What an answer is kept under: a corrected title or year is a new question. */
export function keptUnder(work: CheckedWork, ask: Lacks): string {
  const { id: _, ...asked } = questionFor(work, ask);
  return JSON.stringify(Object.values(asked)).toLowerCase();
}

/** A DOI or a published version to propose. */
export interface Proposal {
  kind: Lacks;
  version: FoundVersion;
}

/** What turning a proposal down is kept under. */
export const turnedDownKey = (work: CheckedWork, proposal: Proposal) =>
  `no|${work.title.trim().toLowerCase()}|${proposal.version.doi.toLowerCase()}`;

/** What was found for a work, unless the person turned it down. */
export function proposalFor(work: CheckedWork, kept: KeptReferences): Proposal | null {
  const kind = lacks(work);
  if (!kind) return null;
  const version = kept.found[keptUnder(work, kind)]?.work;
  if (!version?.doi) return null;
  const proposal = { kind, version };
  return kept.known.includes(turnedDownKey(work, proposal)) ? null : proposal;
}

/** The works that lack something and weren't asked about lately. */
export function toAsk(works: CheckedWork[], kept: KeptReferences, now: number) {
  return works.filter((work) => {
    const kind = lacks(work);
    if (!kind) return false;
    const known = kept.found[keptUnder(work, kind)];
    return !known || (!known.work && now - known.at > ASK_AGAIN_AFTER_MS);
  });
}

/**
 * Looks for what the works lack, a few at a time, one request after the other: the sources take
 * seconds for each. Gives the number of works they didn't answer for. Rejects when the server
 * doesn't answer at all.
 */
export async function lookForVersions(
  works: CheckedWork[],
  ask: AskReferences,
  onFound: (found: Record<string, FoundVersion | null>, done: number) => void,
  signal: AbortSignal,
): Promise<number> {
  let failed = 0;
  for (let at = 0; at < works.length && !signal.aborted; at += AT_ONCE) {
    const batch = works.slice(at, at + AT_ONCE);
    const kinds = batch.map((work) => lacks(work)!);
    const answer = await ask({
      // Numbers, as an ID here can be longer than the server takes.
      works: batch.map((work, n) => ({
        ...questionFor(work, kinds[n]!),
        id: String(n),
      })),
    });
    if (signal.aborted) return failed;
    const found: Record<string, FoundVersion | null> = {};
    batch.forEach((work, n) => {
      const its = answer.works.find((entry) => entry.id === String(n));
      if (!its || its.failed) failed++;
      else found[keptUnder(work, kinds[n]!)] = its.work;
    });
    onFound(found, at + batch.length);
  }
  return failed;
}
