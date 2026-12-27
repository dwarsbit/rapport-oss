import { describe, expect, it, vi } from "vitest";
import { AssistantError } from "../transport";
import type { AssistantReply, SendTurn } from "../types";
import { citedIn } from "./cited";
import { citationsInMarkdown } from "./markdown";
import { runCheck } from "./run";
import type { CheckAnswer, CheckRequest, CitationResult, Passage } from "./types";
import {
  evidenceIn,
  judgeWith,
  readVerdict,
  suggestWith,
  verdictMessages,
} from "./verdict";

const PASSAGES: Passage[] = [
  {
    n: 12,
    page: 4,
    text: "All silencing of discussion is an assump- tion of infallibility.",
  },
  {
    n: 31,
    page: 9,
    text: "No one pretends that actions should be as free as opinions. On the contrary, even opinions lose their immunity, when the circumstances in which they are expressed are such as to constitute a “positive instigation” to some mischievous act.",
  },
];

const [cited] = citedIn(
  "mill.md",
  citationsInMarkdown(
    "Mill has a principle. For Mill, the expression of an opinion may never be restricted [@mill1859, chap. 3].",
  ),
  () => ({
    author: ["Mill, John Stuart"],
    year: "1859",
    source: { binder: "b", item: "i" },
  }),
);

const reply = (content: string): AssistantReply => ({ role: "assistant", content });

describe("the question to the model", () => {
  it("gives the sentence, the one before it and the numbered passages with their pages", () => {
    const [system, user] = verdictMessages(cited!, PASSAGES, "page");
    expect(system!.content).toContain(
      '"supported" | "partly" | "not_found" | "otherwise"',
    );
    expect(user!.content).toBe(
      [
        "The sentence before it, for context only:",
        "Mill has a principle.",
        "",
        "The writer's sentence, which cites Mill 1859, chap. 3:",
        "For Mill, the expression of an opinion may never be restricted.",
        "",
        "Passages from the source:",
        `[1] (page 4) ${PASSAGES[0]!.text}`,
        `[2] (page 9) ${PASSAGES[1]!.text}`,
      ].join("\n"),
    );
  });
});

describe("the model's answer", () => {
  it("finds the words it rests on in the passage, as the source has them", () => {
    expect(
      evidenceIn(
        PASSAGES[0]!,
        "silencing of discussion is an assumption of infallibility",
      ),
    ).toBe("silencing of discussion is an assump- tion of infallibility");
    expect(
      evidenceIn(PASSAGES[1]!, '"positive instigation" to some mischievous act.'),
    ).toBe("“positive instigation” to some mischievous act.");
    expect(evidenceIn(PASSAGES[1]!, "opinions are always free")).toBeNull();
  });

  it("reads the form, also inside a code fence", () => {
    const judged = readVerdict(
      '```json\n{"verdict": "otherwise", "passage": 2, "evidence": "even opinions lose their immunity", "reason": "Mill says opinions can lose their protection {in some cases}."}\n```',
      PASSAGES,
    );
    expect(judged).toEqual({
      verdict: "otherwise",
      passage: PASSAGES[1],
      evidence: "even opinions lose their immunity",
      reason: "Mill says opinions can lose their protection {in some cases}.",
    });
  });

  it("goes by the words when the number is wrong, and shows no words the source lacks", () => {
    expect(
      readVerdict(
        '{"verdict":"partly","passage":1,"evidence":"No one pretends that actions should be as free as opinions","reason":"r"}',
        PASSAGES,
      ),
    ).toMatchObject({ verdict: "partly", passage: PASSAGES[1] });
    const invented = readVerdict(
      '{"verdict":"supported","passage":1,"evidence":"opinions may never be restricted","reason":"r"}',
      PASSAGES,
    );
    expect(invented).toEqual({
      verdict: "supported",
      passage: PASSAGES[0],
      reason: "r",
    });
  });

  it("takes not found without a passage, and nothing else as an answer", () => {
    expect(
      readVerdict(
        '{"verdict":"not_found","passage":null,"evidence":"","reason":"r"}',
        PASSAGES,
      ),
    ).toEqual({
      verdict: "not_found",
      passage: null,
      reason: "r",
    });
    expect(
      readVerdict('{"verdict":"supported","passage":null,"reason":"r"}', PASSAGES),
    ).toBeNull();
    expect(readVerdict('{"verdict":"true"}', PASSAGES)).toBeNull();
    expect(readVerdict("It is supported.", PASSAGES)).toBeNull();
  });

  it("asks once more when the answer isn't the form, then gives up", async () => {
    const answers = ["Sure!", '{"verdict":"not_found","passage":null,"reason":"r"}'];
    const send = vi.fn<SendTurn>(async () => reply(answers.shift() ?? "no"));
    const signal = new AbortController().signal;
    await expect(judgeWith(send)(cited!, PASSAGES, signal)).resolves.toMatchObject({
      verdict: "not_found",
    });
    expect(send).toHaveBeenCalledTimes(2);
    // Without tools: the model only reads.
    expect(send.mock.calls[0]![1]).toEqual([]);
    await expect(judgeWith(send)(cited!, PASSAGES, signal)).rejects.toThrow(
      "couldn't be read",
    );
  });

  it("suggests a wording from the passage the verdict rests on", async () => {
    const send = vi.fn<SendTurn>(async () =>
      reply(
        "“For Mill, opinions lose their immunity when they instigate a mischievous act.”",
      ),
    );
    const result: CitationResult = {
      id: cited!.id,
      kind: "paraphrase",
      verdict: "otherwise",
      quotes: [],
      passage: PASSAGES[1]!,
      reason: "Mill allows limits.",
    };
    const text = await suggestWith(send)(cited!, result, new AbortController().signal);
    expect(text).toBe(
      "For Mill, opinions lose their immunity when they instigate a mischievous act.",
    );
    const user = send.mock.calls[0]![0][1]!.content;
    expect(user).toContain(PASSAGES[1]!.text);
    expect(user).toContain("Mill allows limits.");
  });
});

describe("a run with a model", () => {
  const answers = (extra: Partial<CheckAnswer>) => async (request: CheckRequest) => ({
    citations: request.citations.map((asked) => ({
      id: asked.id,
      source: { state: "found" as const, binder: "b", item: "i", title: "On Liberty" },
      quotes: [],
      passages: PASSAGES,
      ...extra,
    })),
    meaning: "used" as const,
  });

  it("asks no model a binder's team doesn't allow", async () => {
    const judge = vi.fn();
    const verdicts = async (
      ai: "own" | "local",
      model: "ours" | "own-key" | "local",
    ) => {
      const results: CitationResult[] = [];
      await runCheck({
        cited: [cited!],
        check: answers({ ai }),
        judge: async (...args) => {
          judge(...args);
          return { verdict: "supported", reason: "", passage: PASSAGES[0]! };
        },
        model,
        onResult: (result) => results.push(result),
        signal: new AbortController().signal,
      });
      return results.map((result) => result.cant ?? result.verdict);
    };
    expect(await verdicts("own", "ours")).toEqual(["team_model"]);
    expect(await verdicts("local", "own-key")).toEqual(["team_model"]);
    expect(judge).not.toHaveBeenCalled();
    expect(await verdicts("own", "own-key")).toEqual(["supported"]);
    expect(await verdicts("local", "local")).toEqual(["supported"]);
  });

  it("ends when the credits are used up, and says so once", async () => {
    const results: CitationResult[] = [];
    const run = runCheck({
      cited: [cited!, { ...cited!, id: "second" }],
      check: answers({}),
      judge: async () => {
        throw new AssistantError("used_up", "used up");
      },
      onResult: (result) => results.push(result),
      signal: new AbortController().signal,
    });
    await expect(run).rejects.toThrow("AI credits");
    expect(results).toEqual([]);
  });

  it("marks one citation as not checked when the model fails on it", async () => {
    const results: CitationResult[] = [];
    let n = 0;
    await runCheck({
      cited: [cited!, { ...cited!, id: "second" }],
      check: answers({}),
      judge: async () => {
        if (n++ === 0) throw new AssistantError("model_unavailable", "502");
        return { verdict: "partly", reason: "r", passage: PASSAGES[0]! };
      },
      onResult: (result) => results.push(result),
      signal: new AbortController().signal,
    });
    expect(results.map((result) => [result.verdict, result.cant])).toEqual([
      ["cant", "failed"],
      ["partly", undefined],
    ]);
    expect(results[0]!.reason).toContain("didn't answer");
  });
});
