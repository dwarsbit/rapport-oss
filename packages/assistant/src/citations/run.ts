/**
 * Running a check: the citations go to the server a few at a time, which
 * finds each source and checks the quotes. A paraphrase waits for the model
 * with the passages the server picked (`onWaiting`): background.ts asks it
 * about all of them at once. Every result is handed over as it comes, so the
 * panel fills while the check runs.
 */

import { kindOf } from "./cited";
import type {
  CantReason,
  CheckAnswer,
  CheckRequest,
  CheckResponse,
  CheckedQuote,
  CheckedSource,
  Cited,
  CitationResult,
  Passage,
  Verdict,
} from "./types";

/** How many citations one request carries (`CITATION_CHECK_MAX` on the server). */
export const BATCH = 25;

/** A paraphrase the model still has to judge, with what the server found for it. */
export interface Waiting {
  cited: Cited;
  source: CheckedSource;
  passages: Passage[];
  elsewhere?: CitationResult["elsewhere"];
}

/** What the model says of a paraphrase, with the passage it rests on. */
export interface Judgement {
  verdict: Extract<Verdict, "supported" | "partly" | "not_found" | "otherwise">;
  reason: string;
  passage: Passage | null;
  evidence?: string;
}

export interface RunOptions {
  cited: Cited[];
  /** Asks the server. */
  check: (request: CheckRequest) => Promise<CheckResponse>;
  /** Takes the paraphrases for the model; without it only quotes are checked. */
  onWaiting?: (waiting: Waiting) => void;
  /** Whose model judges: a binder's team may allow only some. Ours when absent. */
  model?: "ours" | "own-key" | "local";
  /** Look for passages by meaning too, on the person's AI credits. */
  meaning?: boolean;
  /** What the server said of the search by meaning, when it was asked for. */
  onMeaning?: (state: CheckResponse["meaning"]) => void;
  onResult: (result: CitationResult) => void;
  /** How far the run is: citations done, of how many. */
  onProgress?: (done: number, total: number) => void;
  signal: AbortSignal;
}

/** The verdict of a quote check: every quote word for word, or what is wrong with one. */
export function quoteVerdict(quotes: CheckedQuote[]): Verdict {
  if (quotes.some((quote) => quote.found === "none")) return "not_found";
  if (quotes.some((quote) => quote.found === "close")) return "differs";
  return "word";
}

const cant = (
  cited: Cited,
  reason: CantReason,
  answer?: CheckAnswer,
): CitationResult => ({
  id: cited.id,
  kind: kindOf(cited),
  verdict: "cant",
  cant: reason,
  ...(answer ? { source: answer.source } : {}),
  quotes: [],
});

/**
 * Checks the citations. Those without a reference can't be checked and
 * say so at once. Without a model a paraphrase still asks for its source,
 * so one that can't be read says so; the others wait for a model. Resolves when all are done, or the signal stops it.
 */
export async function runCheck(options: RunOptions): Promise<void> {
  const { cited, check, onWaiting, onResult, onProgress, signal } = options;
  let done = 0;
  const finish = (result: CitationResult) => {
    onResult(result);
    onProgress?.(++done, cited.length);
  };
  const asked: Cited[] = [];
  for (const entry of cited) {
    if (!entry.source) finish(cant(entry, "no_reference"));
    else asked.push(entry);
  }
  /** The other works of the same citation: a quote is in one of them. */
  const siblings = (entry: Cited) =>
    asked.filter(
      (other) =>
        other !== entry && other.file === entry.file && other.found === entry.found,
    );
  // A citation's works stay in one request: their answers are read together.
  const batches: Cited[][] = [];
  for (const entry of asked) {
    const last = batches[batches.length - 1];
    const together = last?.some(
      (other) => other.file === entry.file && other.found === entry.found,
    );
    if (last && (last.length < BATCH || together)) last.push(entry);
    else batches.push([entry]);
  }
  for (const batch of batches) {
    if (signal.aborted) return;
    let answers: Map<string, CheckAnswer>;
    try {
      const response = await check({
        citations: batch.map((entry) => ({
          id: entry.id,
          ...entry.source,
          sentence: entry.found.sentence,
          quotes: entry.found.quotes,
          ...(entry.page ? { page: entry.page } : {}),
          ...(entry.pageTo ? { pageTo: entry.pageTo } : {}),
          passages:
            Boolean(onWaiting) &&
            (kindOf(entry) === "paraphrase" || siblings(entry).length > 0),
        })),
        meaning: Boolean(onWaiting && options.meaning),
      });
      answers = new Map(response.citations.map((answer) => [answer.id, answer]));
      if (onWaiting && options.meaning) options.onMeaning?.(response.meaning);
    } catch (error) {
      if (signal.aborted) return;
      for (const entry of batch)
        finish({ ...cant(entry, "failed"), reason: messageOf(error) });
      continue;
    }
    for (const entry of batch) {
      if (signal.aborted) return;
      const answer = answers.get(entry.id);
      if (!answer) {
        finish(cant(entry, "failed"));
        continue;
      }
      if (answer.source.state !== "found") {
        finish(cant(entry, answer.source.state, answer));
        continue;
      }
      // A quote that another work of the same citation has word for word isn't this one's.
      const elsewhere = new Set(
        siblings(entry).flatMap((other) =>
          (answers.get(other.id)?.quotes ?? [])
            .filter((quote) => quote.found === "exact")
            .map((quote) => quote.quote),
        ),
      );
      const quotes = answer.quotes.filter(
        (quote) => quote.found === "exact" || !elsewhere.has(quote.quote),
      );
      if (quotes.length) {
        const worst =
          quotes.find((quote) => quote.found === "none") ??
          quotes.find((quote) => quote.found === "close") ??
          quotes[0]!;
        finish({
          id: entry.id,
          kind: "quote",
          verdict: quoteVerdict(quotes),
          source: answer.source,
          quotes,
          passage: worst.passage,
        });
        continue;
      }
      if (!onWaiting) {
        done++;
        onProgress?.(done, cited.length);
        continue;
      }
      if (answer.refused) {
        finish(cant(entry, answer.refused, answer));
        continue;
      }
      const model = options.model ?? "ours";
      if (
        answer.ai &&
        (model === "ours" || (answer.ai === "local" && model !== "local"))
      ) {
        finish(cant(entry, "team_model", answer));
        continue;
      }
      const passages = answer.passages ?? [];
      if (!passages.length) {
        finish({
          id: entry.id,
          kind: "paraphrase",
          verdict: "not_found",
          source: answer.source,
          quotes: [],
          passages,
          passage: null,
          ...(answer.elsewhere ? { elsewhere: answer.elsewhere } : {}),
        });
        continue;
      }
      onWaiting({
        cited: entry,
        source: answer.source,
        passages,
        ...(answer.elsewhere ? { elsewhere: answer.elsewhere } : {}),
      });
    }
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "");
