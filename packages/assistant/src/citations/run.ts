/**
 * Running a check: the citations go to the server a few at a time, which
 * finds each source and checks the quotes; a paraphrase then goes to the
 * model with the passages the server picked (`judge`). Every result is
 * handed over as it comes, so the panel fills while the check runs.
 */

import { AssistantError, errorMessage, type AssistantErrorCode } from "../transport";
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
  /** Asks the model about a paraphrase; without it only quotes are checked. */
  judge?: (
    cited: Cited,
    passages: Passage[],
    signal: AbortSignal,
    /** The source as the server found it: its pages or chapters. */
    source?: CheckedSource,
  ) => Promise<Judgement>;
  /** Whose model `judge` asks: a binder's team may allow only some. Ours when absent. */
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
  const { cited, check, judge, onResult, onProgress, signal } = options;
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
            Boolean(judge) &&
            (kindOf(entry) === "paraphrase" || siblings(entry).length > 0),
        })),
        meaning: Boolean(judge && options.meaning),
      });
      answers = new Map(response.citations.map((answer) => [answer.id, answer]));
      if (judge && options.meaning) options.onMeaning?.(response.meaning);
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
      if (!judge) {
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
      const shared = {
        id: entry.id,
        kind: "paraphrase" as const,
        source: answer.source,
        quotes: [],
        passages,
        ...(answer.elsewhere ? { elsewhere: answer.elsewhere } : {}),
      };
      if (!passages.length) {
        finish({ ...shared, verdict: "not_found", passage: null });
        continue;
      }
      try {
        const judged = await patiently(
          () => judge(entry, passages, signal, answer.source),
          signal,
        );
        if (signal.aborted) return;
        finish({ ...shared, ...judged });
      } catch (error) {
        if (signal.aborted) return;
        // What stops this one stops them all: the run ends and says why once.
        if (error instanceof AssistantError && ENDS_RUN.has(error.code))
          throw new Error(errorMessage(error), { cause: error });
        finish({
          ...shared,
          verdict: "cant",
          cant: "failed",
          reason:
            error instanceof AssistantError ? errorMessage(error) : messageOf(error),
        });
      }
    }
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "");

const ENDS_RUN = new Set<AssistantErrorCode>([
  "signed_out",
  "plus_needed",
  "used_up",
  "off",
  "offline",
  "team_policy",
]);

/** The longest a run waits for the model's limit on questions a minute. */
const MOST_WAIT_SECONDS = 65;

/** Asks again, after the wait the server names, when it answers "too many at once". */
async function patiently<T>(ask: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await ask();
    } catch (error) {
      if (
        !(error instanceof AssistantError) ||
        error.code !== "rate_limited" ||
        tries >= 3 ||
        signal.aborted
      )
        throw error;
      const seconds = Math.min(error.retryAfterSeconds ?? 20, MOST_WAIT_SECONDS);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(done, seconds * 1000);
        function done() {
          clearTimeout(timer);
          signal.removeEventListener("abort", done);
          resolve();
        }
        signal.addEventListener("abort", done);
      });
    }
  }
}
