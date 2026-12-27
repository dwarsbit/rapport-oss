import { describe, expect, it, vi } from "vitest";
import { citedIn, countCited, workLabel } from "./cited";
import { citationsInMarkdown } from "./markdown";
import { quoteVerdict, runCheck } from "./run";
import { pageOf, quotesIn, sentencesOf } from "./text";
import type { CheckAnswer, CheckRequest, CitationResult } from "./types";

const PAGE = `---
title: Mill on free speech
---

# Mill on free speech

To silence an opinion is to assume that we cannot be wrong about it [@mill1859, p. 34]. No government is entitled to that.

As Mill puts it, “the peculiar evil of silencing an opinion is that it robs the human race” [@mill1859, p. 31]. Even a false opinion is worth hearing: “He who knows only his own side of the case, knows little of that.” [@mill1859, pp. 67-8]

For Mill, cf. Locke, speech may *never* be restricted [@mill1859, chap. 3; @locke1689, p. 47]. Berlin called this “negative liberty” [@berlin1958].

> If all mankind minus one, were of one opinion, mankind would be no more justified in silencing that one person. [@mill1859, p. 30]

\`\`\`
const x = 1;

not a citation [@code]
\`\`\`

Inline \`[@code]\` neither, and [@mill1859, p. 34] comes again.

\`\`\`bibliography
- key: mill1859
\`\`\`
`;

describe("reading sentences and quotes", () => {
  it("keeps a citation with the sentence it follows", () => {
    expect(
      sentencesOf("One thing \uFFFC. Another, e.g. this. \uFFFC Dr. Mill wrote it."),
    ).toEqual([
      "One thing \uFFFC.",
      "Another, e.g. this \uFFFC.",
      "Dr. Mill wrote it.",
    ]);
  });

  it("finds quotes of three words or more, in any quotation marks", () => {
    expect(
      quotesIn(
        'He wrote “the peculiar evil of silencing” and "it is robbing the human race", a so-called “harm principle”.',
      ),
    ).toEqual(["the peculiar evil of silencing", "it is robbing the human race"]);
    expect(quotesIn("‘It’s the people’s own will [sic],’ he said.")).toEqual([
      "It’s the people’s own will,",
    ]);
    expect(
      quotesIn("“[T]he worth of a State [in the end] is the worth of it”"),
    ).toEqual(["The worth of a State … is the worth of it"]);
  });

  it("reads the page of a citation", () => {
    expect(pageOf("p. 31")).toEqual({ page: 31 });
    expect(pageOf("pp. 67–8")).toEqual({ page: 67, pageTo: 68 });
    expect(pageOf("131-3")).toEqual({ page: 131, pageTo: 133 });
    expect(pageOf("p. 31, n. 2")).toEqual({ page: 31 });
    expect(pageOf("chap. 3")).toBeNull();
    expect(pageOf("")).toBeNull();
  });
});

describe("the citations of a page", () => {
  const found = citationsInMarkdown(PAGE);

  it("reads each citation with its sentence, outside code", () => {
    expect(found.map((c) => c.raw)).toEqual([
      "[@mill1859, p. 34]",
      "[@mill1859, p. 31]",
      "[@mill1859, pp. 67-8]",
      "[@mill1859, chap. 3; @locke1689, p. 47]",
      "[@berlin1958]",
      "[@mill1859, p. 30]",
      "[@mill1859, p. 34]",
    ]);
    expect(found[0]).toMatchObject({
      sentence: "To silence an opinion is to assume that we cannot be wrong about it.",
      quotes: [],
      nth: 0,
      line: 7,
    });
    expect(PAGE.slice(found[0]!.from, found[0]!.to)).toBe("[@mill1859, p. 34]");
    expect(found[6]).toMatchObject({ nth: 1 });
    expect(found[1]!.quotes).toEqual([
      "the peculiar evil of silencing an opinion is that it robs the human race",
    ]);
    expect(found[2]).toMatchObject({
      sentence:
        "Even a false opinion is worth hearing: “He who knows only his own side of the case, knows little of that.”",
      before:
        "As Mill puts it, “the peculiar evil of silencing an opinion is that it robs the human race”.",
    });
    expect(found[3]!.sentence).toBe(
      "For Mill, cf. Locke, speech may never be restricted.",
    );
    expect(found[4]!.quotes).toEqual([]);
  });

  it("gives each citation of a sentence the words it backs", () => {
    const several = citationsInMarkdown(
      "Mill wrote it. Berlin later called this the negative concept of liberty [@berlin1958], and Tocqueville had already feared “the tyranny of the majority over opinion” [@tocqueville1835, p. 254]. Both agree [@a] [@b].",
    );
    expect(several.map((c) => [c.sentence, c.quotes.length, c.before])).toEqual([
      ["Berlin later called this the negative concept of liberty", 0, "Mill wrote it."],
      [
        "and Tocqueville had already feared “the tyranny of the majority over opinion”",
        1,
        "Berlin later called this the negative concept of liberty",
      ],
      ["Both agree.", 0, several[2]!.before],
      ["Both agree.", 0, several[2]!.before],
    ]);
    expect(several[2]!.before).toContain("Tocqueville had already feared");
  });

  it("takes a block quote as a quote", () => {
    expect(found[5]!.quotes).toEqual([
      "If all mankind minus one, were of one opinion, mankind would be no more justified in silencing that one person.",
    ]);
  });

  it("names each cited work and counts what a check would look at", () => {
    const cited = citedIn("Mill.md", found, (key) =>
      key === "mill1859"
        ? {
            author: ["Mill, John Stuart"],
            year: "1859",
            source: { binder: "b", item: "i" },
          }
        : key === "locke1689"
          ? { author: ["Locke, John"], year: "1689", source: { work: { title: "x" } } }
          : null,
    );
    expect(cited.map((entry) => entry.label)).toEqual([
      "Mill 1859, p. 34",
      "Mill 1859, p. 31",
      "Mill 1859, pp. 67-8",
      "Mill 1859, chap. 3",
      "Locke 1689, p. 47",
      "berlin1958",
      "Mill 1859, p. 30",
      "Mill 1859, p. 34",
    ]);
    expect(cited[2]).toMatchObject({ page: 67, pageTo: 68 });
    expect(new Set(cited.map((entry) => entry.id)).size).toBe(cited.length);
    expect(countCited(cited)).toEqual({ quotes: 3, paraphrases: 4, unknown: 1 });
    expect(workLabel({ author: ["A, B", "C, D", "E, F"], year: "2020" }, "k")).toBe(
      "A et al. 2020",
    );
  });
});

describe("a citation's label", () => {
  it("names the work and the place, with p. for a bare page", () => {
    const found = citationsInMarkdown(
      "A [@a, 31]. B [@a, 31-33]. C [@a, chap. 3]. D [@b].",
    );
    const labels = citedIn("x.md", found, (key) =>
      key === "a" ? { author: ["Mill, John Stuart"], year: "1859", source: {} } : null,
    ).map((entry) => entry.label);
    expect(labels).toEqual([
      "Mill 1859, p. 31",
      "Mill 1859, pp. 31–33",
      "Mill 1859, chap. 3",
      "b",
    ]);
  });

  it("reads a passage number as the work's own, not as a page of the file", () => {
    const found = citationsInMarkdown("A [@kant, 51]. B [@kant, 514a].");
    const cited = citedIn("x.md", found, () => ({
      author: ["Kant, Immanuel"],
      year: "1781",
      source: {},
      passages: true,
    }));
    expect(cited.map((entry) => entry.label)).toEqual([
      "Kant 1781, 51",
      "Kant 1781, 514a",
    ]);
    expect(cited.map((entry) => entry.page)).toEqual([undefined, undefined]);
  });
});

describe("running a check", () => {
  const cited = citedIn("Mill.md", citationsInMarkdown(PAGE), (key) =>
    key === "berlin1958"
      ? null
      : { author: [], year: "", source: { binder: "b", item: key } },
  );
  const passage = { n: 1, page: 31, text: "the source" };
  const answerOf = (request: CheckRequest): CheckAnswer[] =>
    request.citations.map((asked) => ({
      id: asked.id,
      source:
        asked.item === "locke1689"
          ? { state: "no_text", binder: "b", item: "locke1689", title: "Letter" }
          : { state: "found", binder: "b", item: asked.item, title: "On Liberty" },
      quotes: asked.quotes.map((quote, at) => ({
        quote,
        found: quote.includes("robs") ? "close" : at === 0 ? "exact" : "none",
        passage,
        onPage: null,
      })),
      ...(asked.passages ? { passages: [passage] } : {}),
    }));

  it("checks quotes alone without a model, and says what can't be checked", async () => {
    const results: CitationResult[] = [];
    const check = vi.fn(async (request: CheckRequest) => ({
      citations: answerOf(request),
      meaning: "not_asked" as const,
    }));
    await runCheck({
      cited,
      check,
      onResult: (result) => results.push(result),
      signal: new AbortController().signal,
    });
    expect(check).toHaveBeenCalledTimes(1);
    expect(check.mock.calls[0]![0].citations.every((c) => !c.passages)).toBe(true);
    expect(results.map((r) => [r.kind, r.verdict, r.cant])).toEqual([
      ["paraphrase", "cant", "no_reference"],
      ["quote", "differs", undefined],
      ["quote", "word", undefined],
      // A paraphrase waits for a model, but one whose source has no text says so now.
      ["paraphrase", "cant", "no_text"],
      ["quote", "word", undefined],
    ]);
  });

  it("asks the model about paraphrases, with the passages the server picked", async () => {
    const results: CitationResult[] = [];
    const judge = vi.fn(async () => ({
      verdict: "otherwise" as const,
      reason: "The source allows it.",
      passage,
      evidence: "the source",
    }));
    await runCheck({
      cited,
      check: async (request) => ({
        citations: answerOf(request),
        meaning: "not_asked",
      }),
      judge,
      onResult: (result) => results.push(result),
      signal: new AbortController().signal,
    });
    expect(judge).toHaveBeenCalledTimes(3);
    expect(results.map((r) => r.verdict)).toEqual([
      "cant",
      "otherwise",
      "differs",
      "word",
      "otherwise",
      "cant",
      "word",
      "otherwise",
    ]);
    expect(results[5]).toMatchObject({ cant: "no_text", source: { title: "Letter" } });
    expect(results[1]).toMatchObject({
      reason: "The source allows it.",
      passages: [passage],
    });
  });

  it("says so when the server doesn't answer", async () => {
    const results: CitationResult[] = [];
    await runCheck({
      cited: cited.slice(1, 2),
      check: async () => {
        throw new Error("Offline.");
      },
      onResult: (result) => results.push(result),
      signal: new AbortController().signal,
    });
    expect(results).toMatchObject([
      { verdict: "cant", cant: "failed", reason: "Offline." },
    ]);
    expect(quoteVerdict([])).toBe("word");
  });
});
