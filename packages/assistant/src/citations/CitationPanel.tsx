/**
 * The citation check's panel, the same in Cursive and Polemic: what will be
 * checked and what it costs before anything runs, then every citation with
 * its verdict next to the passage it rests on. It never changes the draft:
 * a suggested wording is a proposal the person keeps or discards.
 */

import { formatDate, t, tn } from "@scholarkit/i18n";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, AssistantMark } from "../icons";
import {
  ReferenceTab,
  toLookAt,
  type ReferenceTabProps,
} from "../references/ReferenceTab";
import { UsageLine, type UsageSource } from "../parts";
import { countCited } from "./cited";
import { BATCH, runCheck, type RunOptions } from "./run";
import { readKept, writeKept, type KeptCheck } from "./store";
import {
  groupOf,
  type CantReason,
  type CheckedQuote,
  type CheckedSource,
  type CheckRequest,
  type CheckResponse,
  type Cited,
  type CitationResult,
  type ComparedWord,
  type Group,
  type Passage,
  type Verdict,
} from "./types";

/** How paraphrases get their verdict here: a model that is set up, or why there is none. */
export type CitationModel =
  | {
      state: "ready";
      /** On Scholarkit's model, which uses AI credits; otherwise the person's own. */
      ours: boolean;
      /** Who gets the sentence and the passages, as the privacy line names it. */
      provider: string;
      /** A model on this computer: nothing leaves it. */
      local?: boolean;
      judge: NonNullable<RunOptions["judge"]>;
      /** Offers another wording for a sentence its source doesn't back. */
      suggest?: (
        cited: Cited,
        result: CitationResult,
        signal: AbortSignal,
      ) => Promise<string>;
    }
  /** Our model on Free: paraphrases come with Plus. */
  | { state: "plus"; onPlans?: () => void }
  /** No model set up. */
  | { state: "setup"; onSettings?: () => void }
  /** Not allowed here, such as by the project's team. */
  | { state: "blocked"; why: string };

/** A citation to mark in the text. */
export interface CitationMark {
  cited: Cited;
  tone: "bad" | "warn" | "gray";
  selected: boolean;
  /** Mark the citation alone, not the sentence it backs: it is about the work. */
  alone?: boolean;
}

/** A wording the person may put in place of a sentence or a quote. */
export interface Rewording {
  cited: Cited;
  /** What stands in the draft now, and what would replace it. */
  from: string;
  to: string;
  /** A quote is replaced inside its quotation marks; a sentence as a whole. */
  kind: "quote" | "sentence";
}

type Tab = "citations" | "references" | "numbers";

export interface CitationPanelProps {
  /** Names the project on this device: its results are kept under it. */
  project: string;
  /** The other half of the check: the works the draft refers to. */
  references: ReferenceTabProps;
  /** The results of tests in the draft, where the app checks those. */
  numbers?: {
    count: number;
    /** How many don't match. */
    wrong: number;
    tab: ReactNode;
  };
  /** The citations to check: of the open page or file, or of the whole project. */
  cited: Cited[];
  /** Where they are, after the count: "on this page", "in chapter2.tex". */
  where: string;
  /** What the draft is called here: "page" in Cursive, "text" in Polemic. */
  draft: "page" | "text";
  scope?: {
    options: { id: string; label: string }[];
    value: string;
    onChange: (id: string) => void;
  };
  /** Asks the server; null when nobody is signed in. */
  check: ((request: CheckRequest) => Promise<CheckResponse>) | null;
  model: CitationModel;
  /** Look for passages by meaning too (Plus and Pro, on our model). */
  meaning?: boolean;
  usage?: UsageSource | null;
  /** After a run on our model: the app reads the month's use again. */
  onUsed?: () => void;
  selected: string | null;
  /** Shows a citation in the draft; null when none is selected any more. */
  onSelect: (cited: Cited | null) => void;
  onMarks?: (marks: CitationMark[]) => void;
  /** Opens the source in Binder, at the passage when there is one. */
  onOpenSource: (source: CheckedSource, passage?: Passage | null) => void;
  /** Puts a wording in the draft, once the person keeps it. Rejects with why not. */
  onReword?: (rewording: Rewording) => Promise<void>;
  onClose: () => void;
}

const VERDICTS: Record<Verdict, { tone: string; icon: string; label: () => string }> = {
  word: { tone: "ok", icon: "circle-check", label: () => t("Word for word") },
  supported: { tone: "ok", icon: "circle-check", label: () => t("Supported") },
  differs: { tone: "warn", icon: "text-quote", label: () => t("Quote differs") },
  partly: { tone: "warn", icon: "circle-alert", label: () => t("Partly supported") },
  not_found: {
    tone: "warn",
    icon: "search-x",
    label: () => t("Not found in the source"),
  },
  otherwise: { tone: "bad", icon: "circle-x", label: () => t("Says otherwise") },
  cant: { tone: "gray", icon: "circle-minus", label: () => t("Can't check") },
};

export function VerdictPill({ verdict }: { verdict: Verdict }) {
  const { tone, icon, label } = VERDICTS[verdict];
  return (
    <span className="citation-pill" data-tone={tone}>
      <Icon name={icon} size={12} />
      {label()}
    </span>
  );
}

/** Why a citation can't be checked, and what the person can do about it. */
function cantText(reason: CantReason, cited: Cited, title: string): string {
  switch (reason) {
    case "no_reference":
      return t("There is no reference for {key}.", { key: cited.key });
    case "not_in_binder":
      return t(
        "None of your binders holds this work. Add it to a binder, with its PDF, to check it.",
      );
    case "no_file":
      return t(
        "{title} has no file in Binder. Add its PDF, EPUB or web page there to check it.",
        { title },
      );
    case "no_text":
      return t(
        "{title} is a scan without text. Open it in Binder to have its text recognized, with Plus or Pro.",
        { title },
      );
    case "locked":
      return t("{title} is copy protected, so its text can't be read.", { title });
    case "broken":
      return t("The file of {title} doesn't open as a PDF, EPUB or web page.", {
        title,
      });
    case "too_large":
      return t("{title} is too large to read here.", { title });
    case "unavailable":
      return t(
        "The file of {title} couldn't be opened just now. Try again in a minute.",
        {
          title,
        },
      );
    case "team_policy":
      return t("The team of this binder has turned off AI for its sources.");
    case "team_model":
      return t(
        "The team of this binder doesn't allow the model you use here on its sources. Choose another in Settings.",
      );
    case "failed":
      return t("The check didn't finish for this citation. Try again.");
  }
}

/** A short reason for the start screen: "Berlin 1958 has no file in Binder." */
function cantShort(state: CheckedSource["state"], label: string): string {
  switch (state) {
    case "not_in_binder":
      return t("{work} isn't in your binders.", { work: label });
    case "no_file":
      return t("{work} has no file in Binder.", { work: label });
    case "no_text":
      return t("{work} is a scan without text.", { work: label });
    case "locked":
      return t("{work} is copy protected.", { work: label });
    default:
      return t("{work} can't be read.", { work: label });
  }
}

const placeLabel = (source: CheckedSource | undefined, passage: Passage | null) =>
  passage?.page == null
    ? t("Open in Binder")
    : source?.unit === "chapter"
      ? t("Open chapter {n} in Binder", { n: passage.page })
      : t("Open p. {n} in Binder", { n: passage.page });

function Words({ words, tone }: { words: ComparedWord[]; tone: "del" | "add" }) {
  // Words that differ and stand together are marked as one.
  const runs: ComparedWord[] = [];
  for (const word of words) {
    const last = runs[runs.length - 1];
    if (last && last.same === word.same) last.text += ` ${word.text}`;
    else runs.push({ ...word });
  }
  return (
    <>
      {runs.map((run, at) => (
        <span key={at}>
          {at > 0 && " "}
          {run.same ? run.text : <mark data-tone={tone}>{run.text}</mark>}
        </span>
      ))}
    </>
  );
}

function SourceLink({
  source,
  passage,
  onOpen,
}: {
  source: CheckedSource | undefined;
  passage: Passage | null;
  onOpen: CitationPanelProps["onOpenSource"];
}) {
  if (!source?.binder) return null;
  return (
    <button
      type="button"
      className="citation-link"
      onClick={(event) => {
        event.stopPropagation();
        onOpen(source, passage);
      }}
    >
      <Icon name="book-open" size={12} />
      {placeLabel(source, passage)}
    </button>
  );
}

/** One quote of a card: the person's words, the source's, and what differs. */
function QuoteBody({
  quote,
  cited,
  source,
  onOpen,
}: {
  quote: CheckedQuote;
  cited: Cited;
  source: CheckedSource | undefined;
  onOpen: CitationPanelProps["onOpenSource"];
}) {
  const citedPage = cited.pageTo
    ? `pp. ${cited.page}–${cited.pageTo}`
    : cited.page
      ? `p. ${cited.page}`
      : "";
  return (
    <>
      <div className="citation-section">
        <div className="citation-label">{t("Your quote")}</div>
        <div className="citation-draft">
          “
          {quote.quoteWords ? (
            <Words words={quote.quoteWords} tone="del" />
          ) : (
            quote.quote
          )}
          ”
        </div>
      </div>
      {quote.passage && (
        <div className="citation-section">
          <div className="citation-label">
            {t("The source")}
            <span className="assistant-grow" />
            <SourceLink source={source} passage={quote.passage} onOpen={onOpen} />
          </div>
          <blockquote className="citation-source">
            {quote.sourceWords ? (
              <>
                “<Words words={quote.sourceWords} tone="add" />”
              </>
            ) : (
              quote.passage.text
            )}
          </blockquote>
        </div>
      )}
      {quote.found === "none" && (
        <div className="citation-section">
          <div className="citation-why">
            {t(
              "These words aren't in the text of the source, on any page. They may be from another work or another edition.",
            )}
          </div>
        </div>
      )}
      {quote.found !== "none" && quote.onPage === false && quote.passage && (
        <div className="citation-section">
          <div className="citation-why">
            <Icon name="file-text" size={14} />
            <span>
              {t(
                "You cite {cited}. These words are on page {page} of the file, which may be numbered differently from the print.",
                { cited: citedPage, page: quote.passage.page ?? 0 },
              )}
            </span>
          </div>
        </div>
      )}
    </>
  );
}

function Card({
  cited,
  result,
  fine,
  open,
  model,
  draft,
  onToggle,
  onFine,
  onOpenSource,
  onReword,
}: {
  cited: Cited;
  result: CitationResult;
  fine: boolean;
  open: boolean;
  model: CitationModel;
  draft: "page" | "text";
  onToggle: () => void;
  onFine: (fine: boolean) => void;
  onOpenSource: CitationPanelProps["onOpenSource"];
  onReword?: CitationPanelProps["onReword"];
}) {
  const [shown, setShown] = useState(false);
  const [proposal, setProposal] = useState<
    | { state: "asking" }
    | { state: "open"; rewording: Rewording }
    | { state: "kept" }
    | { state: "failed"; why: string }
    | null
  >(null);
  const asking = useRef<AbortController | null>(null);
  useEffect(() => () => asking.current?.abort(), []);
  const title = result.source?.title ?? cited.label;
  const group = groupOf(result);
  const close = result.quotes.find((quote) => quote.found === "close");

  const suggest = async () => {
    if (model.state !== "ready" || !model.suggest) return;
    asking.current?.abort();
    const controller = new AbortController();
    asking.current = controller;
    setProposal({ state: "asking" });
    try {
      const to = await model.suggest(cited, result, controller.signal);
      if (controller.signal.aborted) return;
      setProposal({
        state: "open",
        rewording: { cited, from: cited.found.sentence, to, kind: "sentence" },
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      setProposal({
        state: "failed",
        why: error instanceof Error && error.message ? error.message : t("Try again."),
      });
    }
  };
  const keep = async (rewording: Rewording) => {
    try {
      await onReword?.(rewording);
      setProposal({ state: "kept" });
    } catch (error) {
      setProposal({
        state: "failed",
        why: error instanceof Error && error.message ? error.message : t("Try again."),
      });
    }
  };

  return (
    <div
      className="citation-card"
      data-open={open || undefined}
      data-fine={fine || undefined}
    >
      <button
        type="button"
        className="citation-card-top"
        aria-expanded={open}
        onClick={onToggle}
      >
        <VerdictPill verdict={result.verdict} />
        {fine && <span className="assistant-muted">{t("Marked as fine")}</span>}
        <span className="assistant-grow" />
        <span className="citation-where">{cited.label}</span>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={14} />
      </button>
      {!open && (
        <button type="button" className="citation-excerpt" onClick={onToggle}>
          {result.kind === "quote" && cited.found.quotes[0]
            ? `“${(result.quotes.find((q) => q.found !== "exact") ?? result.quotes[0])?.quote ?? cited.found.quotes[0]}”`
            : cited.found.sentence}
        </button>
      )}
      {!open && result.elsewhere && result.verdict === "not_found" && (
        <div className="citation-pointer">
          <Icon name="corner-down-right" size={12} />
          <span>
            {t("A close passage is in another source:")} <b>{result.elsewhere.title}</b>
          </span>
        </div>
      )}
      {open && result.verdict === "cant" && (
        <>
          <div className="citation-section" data-first>
            <div className="citation-label">
              {draft === "page" ? t("Your page") : t("Your text")}
            </div>
            <div className="citation-draft">{cited.found.sentence}</div>
          </div>
          <div className="citation-section">
            <div className="citation-why">
              {result.cant === "no_reference"
                ? draft === "page"
                  ? t("This page has no reference for {key}.", { key: cited.key })
                  : t("The bibliography has no entry for {key}.", { key: cited.key })
                : cantText(result.cant ?? "failed", cited, title)}
              {result.cant === "failed" && result.reason ? ` ${result.reason}` : ""}
            </div>
          </div>
          {result.source?.binder && (
            <div className="citation-card-foot">
              <SourceLink source={result.source} passage={null} onOpen={onOpenSource} />
            </div>
          )}
        </>
      )}
      {open && result.verdict !== "cant" && result.kind === "quote" && (
        <>
          {result.quotes.map((quote, at) => (
            <div key={at} className="citation-quote" data-first={at === 0 || undefined}>
              <QuoteBody
                quote={quote}
                cited={cited}
                source={result.source}
                onOpen={onOpenSource}
              />
            </div>
          ))}
        </>
      )}
      {open && result.verdict !== "cant" && result.kind === "paraphrase" && (
        <>
          <div className="citation-section" data-first>
            <div className="citation-label">
              {draft === "page" ? t("Your page") : t("Your text")}
            </div>
            <div className="citation-draft">{cited.found.sentence}</div>
          </div>
          {result.passage && (
            <div className="citation-section">
              <div className="citation-label">
                {t("The source")}
                <span className="assistant-grow" />
                <SourceLink
                  source={result.source}
                  passage={result.passage}
                  onOpen={onOpenSource}
                />
              </div>
              <blockquote className="citation-source">
                {result.evidence ? `“${result.evidence}”` : result.passage.text}
              </blockquote>
            </div>
          )}
          <div className="citation-section">
            <div className="citation-why">
              {result.reason ||
                (result.passages?.length
                  ? t("No passage of the source says this.")
                  : t(
                      "No passage of the source shares this sentence's words or meaning.",
                    ))}
            </div>
          </div>
          {result.elsewhere && result.verdict === "not_found" && (
            <div className="citation-section">
              <div className="citation-label">
                {t("A close passage is in another source: {title}", {
                  title: result.elsewhere.title,
                })}
                <span className="assistant-grow" />
                <SourceLink
                  source={{
                    state: "found",
                    binder: result.elsewhere.binder,
                    item: result.elsewhere.item,
                    path: result.elsewhere.path,
                    title: result.elsewhere.title,
                  }}
                  passage={{
                    n: 0,
                    page: result.elsewhere.page,
                    text: result.elsewhere.text,
                  }}
                  onOpen={onOpenSource}
                />
              </div>
              <blockquote className="citation-source" data-other>
                {result.elsewhere.text}
              </blockquote>
            </div>
          )}
          {Boolean(result.passages?.length) && (
            <div className="citation-section">
              <div className="citation-compared">
                <Icon name="text-search" size={12} />
                {tn(
                  result.passages?.length ?? 0,
                  "Compared with the closest passage",
                  "Compared with the {count} closest passages",
                )}
                <span className="assistant-grow" />
                <button
                  type="button"
                  className="citation-link"
                  onClick={() => setShown((on) => !on)}
                >
                  {shown ? t("Hide them") : t("Show them")}
                </button>
              </div>
              {shown &&
                result.passages?.map((passage) => (
                  <div key={passage.n} className="citation-passage">
                    <div className="citation-label">
                      <span className="assistant-grow" />
                      <SourceLink
                        source={result.source}
                        passage={passage}
                        onOpen={onOpenSource}
                      />
                    </div>
                    <blockquote className="citation-source" data-other>
                      {passage.text}
                    </blockquote>
                  </div>
                ))}
            </div>
          )}
        </>
      )}
      {open && proposal?.state === "open" && (
        <div className="citation-section">
          <div className="citation-label">
            {proposal.rewording.kind === "quote"
              ? t("The source's words")
              : t("Suggested wording")}
          </div>
          <div className="citation-proposal">
            {proposal.rewording.kind === "quote"
              ? `“${proposal.rewording.to}”`
              : proposal.rewording.to}
          </div>
        </div>
      )}
      {open && proposal?.state === "failed" && (
        <div className="citation-section">
          <div className="citation-why" data-tone="bad">
            {t("That didn't work.")} {proposal.why}
          </div>
        </div>
      )}
      {open && result.verdict !== "cant" && (group === "look" || fine || proposal) && (
        <div className="citation-card-foot">
          {proposal?.state === "open" ? (
            <>
              <span className="assistant-muted assistant-grow">
                {t("Nothing changes until you keep it.")}
              </span>
              <button
                type="button"
                className="assistant-button"
                data-variant="ghost"
                onClick={() => setProposal(null)}
              >
                {t("Discard")}
              </button>
              <button
                type="button"
                className="assistant-button"
                data-variant="primary"
                onClick={() => void keep(proposal.rewording)}
              >
                <Icon name="check" size={14} />
                {t("Keep")}
              </button>
            </>
          ) : proposal?.state === "kept" ? (
            <span className="assistant-muted assistant-grow">
              {draft === "page"
                ? t("Kept. Check the page again to see it.")
                : t("Kept. Check the text again to see it.")}
            </span>
          ) : (
            <>
              {onReword && close?.sourceWords && group === "look" && (
                <button
                  type="button"
                  className="assistant-button"
                  onClick={() =>
                    setProposal({
                      state: "open",
                      rewording: {
                        cited,
                        from: close.quote,
                        to: sourceQuote(close.sourceWords ?? []),
                        kind: "quote",
                      },
                    })
                  }
                >
                  <Icon name="text-quote" size={14} />
                  {t("Use the source's words")}
                </button>
              )}
              {onReword &&
                result.kind === "paraphrase" &&
                group === "look" &&
                model.state === "ready" &&
                model.suggest && (
                  <button
                    type="button"
                    className="assistant-button"
                    disabled={proposal?.state === "asking"}
                    onClick={() => void suggest()}
                  >
                    <Icon
                      name={proposal?.state === "asking" ? "loader-circle" : "pen-line"}
                      size={14}
                      className={
                        proposal?.state === "asking" ? "assistant-spin" : undefined
                      }
                    />
                    {t("Suggest wording")}
                  </button>
                )}
              <span className="assistant-grow" />
              {(group === "look" || fine) && (
                <button
                  type="button"
                  className="assistant-button"
                  data-variant="ghost"
                  onClick={() => onFine(!fine)}
                >
                  {fine ? t("Not fine after all") : t("Mark as fine")}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** The source's words as a quote: without the punctuation that ends them. */
export const sourceQuote = (words: ComparedWord[]) =>
  words
    .map((word) => word.text)
    .join(" ")
    .replace(/^["“‘'(]+|["”’')]+$/g, "")
    .replace(/[,;:]$/, "");

const keyOfSource = (cited: Cited) => JSON.stringify(cited.source);
const NO_SOURCES = new Map<string, CheckedSource>();
/** The time, read where the panel acts on a click or names when a check ran. */
const now = () => Date.now();
/** When a check ran: its time, with the day when that wasn't in the last hours. */
const checkedAt = (at: number) =>
  formatDate(new Date(at), {
    hour: "numeric",
    minute: "2-digit",
    ...(now() - at > 20 * 3_600_000 ? { day: "numeric", month: "short" } : {}),
  });

export function CitationPanel(props: CitationPanelProps) {
  const { project, cited, model, check, draft } = props;
  const [kept, setKept] = useState<KeptCheck>(() => readKept(project));
  const [tab, setTab] = useState<Tab>(() =>
    // A text that only has results of tests opens on those.
    props.numbers?.count && !cited.length && !props.references.rows.length
      ? "numbers"
      : "citations",
  );
  const [fresh, setFresh] = useState(false);
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null);
  const [filter, setFilter] = useState<Group>("look");
  const [problem, setProblem] = useState<string | null>(null);
  const run = useRef<AbortController | null>(null);
  // Changed only through `save`, so a run that hands over results one by one reads the latest.
  const keptNow = useRef(kept);

  // The app gives each project a panel of its own (a key), so this state is one project's.
  useEffect(() => () => run.current?.abort(), []);

  const save = (next: KeptCheck) => {
    keptNow.current = next;
    setKept(next);
    writeKept(project, next);
  };

  // What the binders have for each cited work, asked once before anything runs.
  const [looked, setLooked] = useState<{
    asked: string;
    found: Map<string, CheckedSource>;
  } | null>(null);
  const sourceKeys = useMemo(
    () => [...new Set(cited.filter((c) => c.source).map(keyOfSource))].sort(),
    [cited],
  );
  const asked = sourceKeys.join("\n");
  const signedIn = check !== null;
  useEffect(() => {
    if (!check || !sourceKeys.length) return;
    let stale = false;
    void (async () => {
      const found = new Map<string, CheckedSource>();
      try {
        for (let at = 0; at < sourceKeys.length; at += BATCH) {
          const batch = sourceKeys.slice(at, at + BATCH);
          const response = await check({
            citations: batch.map((key, n) => ({
              id: String(n),
              ...(JSON.parse(key) as Cited["source"]),
              sentence: "",
              quotes: [],
              passages: false,
            })),
            meaning: false,
          });
          for (const answer of response.citations) {
            const key = batch[Number(answer.id)];
            if (key) found.set(key, answer.source);
          }
        }
      } catch {
        // The start screen then counts without the binders; the run says what went wrong.
      }
      if (!stale) setLooked({ asked, found });
    })();
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `asked` names the sources
  }, [asked, signedIn]);
  /** Null while the binders are being asked. */
  const sources: Map<string, CheckedSource> | null =
    !check || !sourceKeys.length
      ? NO_SOURCES
      : looked?.asked === asked
        ? looked.found
        : null;

  const stateOf = (entry: Cited) =>
    entry.source ? sources?.get(keyOfSource(entry))?.state : undefined;
  const checkable = cited.filter(
    (entry) => entry.source && (stateOf(entry) ?? "found") === "found",
  );
  const counts = countCited(checkable);
  const unreadable = cited.filter((entry) => !checkable.includes(entry));

  const results = useMemo(
    () =>
      cited.flatMap((entry) => {
        const result = kept.results[entry.id];
        return result ? [{ cited: entry, result }] : [];
      }),
    [cited, kept],
  );
  const fine = useMemo(() => new Set(kept.fine), [kept.fine]);
  const groupOfEntry = (result: CitationResult): Group =>
    fine.has(result.id) && result.verdict !== "cant" ? "fine" : groupOf(result);
  const byGroup = (group: Group) =>
    results.filter(({ result }) => groupOfEntry(result) === group);
  const unchecked = cited.filter((entry) => !kept.results[entry.id]);
  const view = running || (results.length && !fresh) ? "results" : "start";

  const { onMarks, selected } = props;
  useEffect(() => {
    if (tab !== "citations") return;
    onMarks?.(
      view === "results"
        ? results.flatMap(({ cited: entry, result }) => {
            const group = groupOfEntry(result);
            return group === "fine"
              ? []
              : [
                  {
                    cited: entry,
                    tone:
                      group === "cant"
                        ? ("gray" as const)
                        : result.verdict === "otherwise"
                          ? ("bad" as const)
                          : ("warn" as const),
                    selected: entry.id === selected,
                  },
                ];
          })
        : [],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the marks follow these alone
  }, [results, fine, selected, view, tab]);
  useEffect(() => () => onMarks?.([]), []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (entries: Cited[], withModel: boolean) => {
    if (!check) return;
    run.current?.abort();
    const controller = new AbortController();
    run.current = controller;
    setProblem(null);
    setFresh(false);
    setRunning({ done: 0, total: entries.length });
    // A check starts over for its citations: their old results go first.
    const ids = new Set(entries.map((entry) => entry.id));
    save({
      at: now(),
      results: Object.fromEntries(
        Object.entries(keptNow.current.results).filter(([id]) => !ids.has(id)),
      ),
      fine: keptNow.current.fine,
    });
    const judge = withModel && model.state === "ready" ? model.judge : undefined;
    void runCheck({
      cited: entries,
      check,
      ...(judge ? { judge } : {}),
      ...(model.state === "ready"
        ? { model: model.ours ? "ours" : model.local ? "local" : "own-key" }
        : {}),
      meaning: Boolean(judge && props.meaning),
      signal: controller.signal,
      onResult: (result) =>
        save({
          ...keptNow.current,
          at: now(),
          results: { ...keptNow.current.results, [result.id]: result },
        }),
      onProgress: (done, total) => setRunning({ done, total }),
    })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setProblem(error instanceof Error ? error.message : t("Try again."));
      })
      .finally(() => {
        if (run.current === controller) {
          run.current = null;
          setRunning(null);
          if (judge && model.state === "ready" && model.ours) props.onUsed?.();
        }
      });
  };

  const { numbers } = props;
  const tabs: { id: Tab; label: string; count: number; alerts: number }[] = [
    { id: "citations", label: t("Citations"), count: cited.length, alerts: 0 },
    {
      id: "references",
      label: t("References"),
      count: props.references.rows.length,
      alerts: toLookAt(props.references.rows),
    },
    ...(numbers
      ? [
          {
            id: "numbers" as const,
            label: t("Test results"),
            count: numbers.count,
            alerts: numbers.wrong,
          },
        ]
      : []),
  ];
  const again =
    tab === "references"
      ? check && props.references.rows.length
        ? () => void props.references.notices.renew().catch(() => {})
        : null
      : tab === "citations" && view === "results" && !running
        ? () => {
            props.onSelect(null);
            setFresh(true);
          }
        : null;
  const head = (
    <>
      <header className="assistant-panel-head">
        <span className="citation-head-icon">
          <Icon name="book-open-check" />
        </span>
        <h2>{t("Check")}</h2>
        <span className="assistant-grow" />
        {again && (
          <button
            type="button"
            className="assistant-icon"
            title={t("Check again")}
            onClick={again}
          >
            <Icon name="refresh-cw" />
          </button>
        )}
        <button
          type="button"
          className="assistant-icon"
          title={t("Close")}
          onClick={props.onClose}
        >
          <Icon name="x" />
        </button>
      </header>
      <div className="check-tabs" role="tablist" aria-label={t("What to check")}>
        {tabs.map(({ id, label, count, alerts }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              props.onSelect(null);
              setTab(id);
            }}
          >
            {label}
            {alerts ? <b data-tone="bad">{alerts}</b> : <b>{count}</b>}
          </button>
        ))}
      </div>
    </>
  );

  if (tab === "references")
    return (
      <aside className="assistant-panel citation-panel" aria-label={t("Check")}>
        {head}
        <ReferenceTab {...props.references} onMarks={onMarks} />
      </aside>
    );

  if (tab === "numbers" && numbers)
    return (
      <aside className="assistant-panel citation-panel" aria-label={t("Check")}>
        {head}
        {numbers.tab}
      </aside>
    );

  if (view === "start") {
    const paraphrases = model.state === "ready" ? counts.paraphrases : 0;
    const total = counts.quotes + paraphrases;
    const reasons = [
      ...new Map(
        unreadable.map((entry) => [
          entry.source ? keyOfSource(entry) : `key:${entry.key}`,
          entry.source
            ? cantShort(
                stateOf(entry) ?? "unavailable",
                entry.label.split(",")[0] ?? entry.label,
              )
            : draft === "page"
              ? t("This page has no reference for {key}.", { key: entry.key })
              : t("The bibliography has no entry for {key}.", { key: entry.key }),
        ]),
      ).values(),
    ];
    return (
      <aside className="assistant-panel citation-panel" aria-label={t("Check")}>
        {head}
        <div className="citation-body">
          <p className="citation-intro">
            {draft === "page"
              ? t(
                  "Compares each citation with its source in Binder. Nothing changes in your page.",
                )
              : t(
                  "Compares each citation with its source in Binder. Nothing changes in your text.",
                )}
          </p>
          <div className="citation-scope">
            {props.scope && (
              <div
                role="radiogroup"
                aria-label={t("What to check")}
                className="assistant-segmented"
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
            <span className="assistant-grow" />
            <span className="assistant-muted">
              {tn(cited.length, "{count} citation", "{count} citations")}
            </span>
          </div>
          {!check ? (
            <div className="citation-why">
              {t(
                "Sign in to your Scholarkit account to check citations against the sources in your binders.",
              )}
            </div>
          ) : cited.length === 0 ? (
            <div className="citation-why">
              {draft === "page"
                ? t(
                    "No citations here yet. Cite a work from one of your binders, and check it against its source.",
                  )
                : t(
                    "No citations here yet. Cite a work that is in one of your binders, and check it against its source.",
                  )}
            </div>
          ) : (
            <>
              <div className="citation-plan">
                <div className="citation-plan-row">
                  <span className="citation-plan-icon" data-tint>
                    <Icon name="text-quote" />
                  </span>
                  <div>
                    <div className="citation-plan-count">
                      {tn(counts.quotes, "{count} quote", "{count} quotes")}
                    </div>
                    <div className="citation-plan-text">
                      {t("Checked word for word, with the page. No AI, on every plan.")}
                    </div>
                  </div>
                </div>
                <div className="citation-plan-row">
                  <span className="citation-plan-icon">
                    <AssistantMark size="sm" />
                  </span>
                  <div>
                    <div className="citation-plan-count">
                      {tn(
                        counts.paraphrases,
                        "{count} paraphrase",
                        "{count} paraphrases",
                      )}
                      {model.state === "plus" && (
                        <span className="citation-badge">{"Plus"}</span>
                      )}
                    </div>
                    <div className="citation-plan-text">
                      {model.state === "ready"
                        ? model.ours
                          ? t(
                              "The assistant finds the closest passages and says whether they support your sentence. Uses a little of this month's AI credits.",
                            )
                          : t(
                              "The assistant finds the closest passages and says whether they support your sentence. Runs on your own model.",
                            )
                        : model.state === "plus"
                          ? t(
                              "The assistant finds the closest passages and says whether they support your sentence. With Plus or Pro, or with your own key.",
                            )
                          : model.state === "setup"
                            ? t(
                                "The assistant finds the closest passages and says whether they support your sentence. Set up the assistant in Settings for these.",
                              )
                            : model.why}
                    </div>
                  </div>
                </div>
                {(unreadable.length > 0 || sources === null) && (
                  <div className="citation-plan-row">
                    <span className="citation-plan-icon">
                      <Icon
                        name={sources === null ? "loader-circle" : "circle-minus"}
                        className={sources === null ? "assistant-spin" : undefined}
                      />
                    </span>
                    <div>
                      <div className="citation-plan-count">
                        {sources === null
                          ? t("Looking for the sources in Binder…")
                          : tn(
                              unreadable.length,
                              "{count} can't be checked",
                              "{count} can't be checked",
                            )}
                      </div>
                      {sources !== null && (
                        <div className="citation-plan-text">
                          {reasons.slice(0, 3).join(" ")}
                          {reasons.length > 3 &&
                            ` ${tn(reasons.length - 3, "And {count} more.", "And {count} more.")}`}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              {problem && (
                <div className="citation-why" data-tone="bad">
                  {problem}
                </div>
              )}
              <div className="citation-actions">
                {model.state === "plus" && model.onPlans && (
                  <button
                    type="button"
                    className="assistant-button"
                    onClick={model.onPlans}
                  >
                    {t("See plans")}
                  </button>
                )}
                {model.state === "setup" && model.onSettings && (
                  <button
                    type="button"
                    className="assistant-button"
                    onClick={model.onSettings}
                  >
                    {t("Open Settings")}
                  </button>
                )}
                {model.state === "ready" && counts.quotes > 0 && paraphrases > 0 && (
                  <button
                    type="button"
                    className="assistant-button"
                    disabled={sources === null}
                    onClick={() => start(cited, false)}
                  >
                    {t("Quotes only")}
                  </button>
                )}
                <button
                  type="button"
                  className="assistant-button"
                  data-variant="primary"
                  disabled={sources === null || total === 0}
                  onClick={() => start(cited, model.state === "ready")}
                >
                  {paraphrases > 0
                    ? tn(total, "Check {count} citation", "Check {count} citations")
                    : tn(counts.quotes, "Check {count} quote", "Check {count} quotes")}
                </button>
              </div>
              <div className="citation-legend">
                <div className="citation-label">{t("What each citation gets")}</div>
                <div className="citation-pills">
                  {LEGEND.map((verdict) => (
                    <VerdictPill key={verdict} verdict={verdict} />
                  ))}
                </div>
                <p className="assistant-muted">
                  {t(
                    "Every verdict comes with the passage it rests on, and a link to the page in Binder.",
                  )}
                </p>
              </div>
            </>
          )}
          <span className="assistant-grow" />
          <p className="citation-privacy">
            <Icon name="shield-check" size={12} />
            <span>
              {model.state !== "ready"
                ? t(
                    "Quotes are checked without AI. Nothing leaves your Scholarkit account.",
                  )
                : model.local
                  ? t(
                      "For the paraphrases, your sentence and the source's passages go to the model on your computer.",
                    )
                  : model.ours
                    ? t(
                        "For the paraphrases, your sentence and the source's passages go to Mistral, in the EU. They aren't used for training.",
                      )
                    : t(
                        "For the paraphrases, your sentence and the source's passages go to {provider}, with your key.",
                        { provider: model.provider },
                      )}
            </span>
          </p>
        </div>
      </aside>
    );
  }

  const groups: [Group, string][] = [
    ["look", t("To look at")],
    ["fine", t("Fine")],
    ["cant", t("Can't check")],
  ];
  const shown = byGroup(filter);
  return (
    <aside className="assistant-panel citation-panel" aria-label={t("Check")}>
      {head}
      <div className="citation-summary">
        <div className="citation-summary-line">
          <span>
            {tn(cited.length, "{count} citation", "{count} citations")} {props.where}
          </span>
          <span className="assistant-grow" />
          {running ? (
            <>
              <span className="assistant-muted">
                {t("Checking {done} of {total}…", {
                  done: Math.min(running.done + 1, running.total),
                  total: running.total,
                })}
              </span>
              <button
                type="button"
                className="citation-link"
                onClick={() => run.current?.abort()}
              >
                {t("Stop")}
              </button>
            </>
          ) : (
            kept.at > 0 && (
              <span className="assistant-muted">
                {t("Checked {when}", { when: checkedAt(kept.at) })}
              </span>
            )
          )}
        </div>
        {running && (
          <div className="citation-progress" aria-hidden>
            <i style={{ width: `${(running.done / (running.total || 1)) * 100}%` }} />
          </div>
        )}
        <div className="citation-filters" role="tablist">
          {groups.map(([group, label]) => (
            <button
              key={group}
              type="button"
              role="tab"
              aria-selected={group === filter}
              className="citation-filter"
              onClick={() => setFilter(group)}
            >
              {label}
              <b>{byGroup(group).length}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="citation-list">
        {problem && (
          <div className="citation-why" data-tone="bad">
            {problem}
          </div>
        )}
        {shown.map(({ cited: entry, result }) => (
          <Card
            key={entry.id}
            cited={entry}
            result={result}
            fine={fine.has(entry.id)}
            open={entry.id === props.selected}
            model={model}
            draft={draft}
            onToggle={() => props.onSelect(entry.id === props.selected ? null : entry)}
            onFine={(on) =>
              save({
                ...keptNow.current,
                fine: on
                  ? [...keptNow.current.fine.filter((id) => id !== entry.id), entry.id]
                  : keptNow.current.fine.filter((id) => id !== entry.id),
              })
            }
            onOpenSource={props.onOpenSource}
            onReword={props.onReword}
          />
        ))}
        {!shown.length && !running && (
          <p className="citation-none">
            {filter === "look"
              ? t("Nothing to look at: every checked citation matches its source.")
              : filter === "fine"
                ? t("No citation is fine yet.")
                : t("Every citation could be checked.")}
          </p>
        )}
        {!running && unchecked.length > 0 && (
          <p className="citation-none">
            {tn(
              unchecked.length,
              "{count} citation isn't checked yet: it is new, it changed, or it is a paraphrase.",
              "{count} citations aren't checked yet: they are new, they changed, or they are paraphrases.",
            )}{" "}
            <button
              type="button"
              className="citation-link"
              onClick={() => {
                props.onSelect(null);
                setFresh(true);
              }}
            >
              {t("Check again")}
            </button>
          </p>
        )}
      </div>
      <div className="citation-foot">
        <span className="citation-foot-line">
          <Icon name="info" size={12} />
          {draft === "page"
            ? t("Only you change your page.")
            : t("Only you change your text.")}
        </span>
        {props.usage && <UsageLine source={props.usage} />}
      </div>
    </aside>
  );
}

const LEGEND: Verdict[] = [
  "word",
  "differs",
  "supported",
  "partly",
  "not_found",
  "otherwise",
  "cant",
];
