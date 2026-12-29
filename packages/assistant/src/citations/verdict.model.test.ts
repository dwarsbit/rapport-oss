/**
 * Asks a real model for the verdict on every pair of the test set. It runs
 * only with a key:
 *
 *   CITATION_MODEL_KEY=… pnpm vitest run src/citations/verdict.model.test.ts
 *
 * `CITATION_MODEL_URL` (an OpenAI-style address, Mistral's by default) and
 * `CITATION_MODEL` (mistral-large-latest by default) choose another model.
 */

import { describe, expect, it } from "vitest";
import type { AssistantReply, ChatMessage } from "../types";
import type { Judgement } from "./run";
import type { Cited, Passage } from "./types";
import { readVerdict, verdictMessages } from "./verdict";
import { VERDICT_SOURCES } from "./verdict-pairs";

const KEY = process.env.CITATION_MODEL_KEY;
const URL = (process.env.CITATION_MODEL_URL ?? "https://api.mistral.ai/v1").replace(
  /\/$/,
  "",
);
const MODEL = process.env.CITATION_MODEL ?? "mistral-large-latest";

/** At least this share of the verdicts is the expected one. */
const RIGHT = 0.8;

async function send(messages: ChatMessage[]): Promise<AssistantReply> {
  for (let tries = 0; ; tries++) {
    const response = await fetch(`${URL}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ model: MODEL, messages, temperature: 0 }),
    });
    if (response.status === 429 && tries < 5) {
      await new Promise((done) => setTimeout(done, 2000 * (tries + 1)));
      continue;
    }
    if (!response.ok) throw new Error(`The model answered ${response.status}.`);
    const body = (await response.json()) as {
      choices: { message: { content: string } }[];
    };
    return { content: body.choices[0]?.message.content ?? "" } as AssistantReply;
  }
}

const citedOf = (label: string, sentence: string, index: number): Cited => ({
  id: `pair-${index}`,
  file: "draft.md",
  found: {
    index,
    raw: "[@work]",
    nth: index,
    from: 0,
    to: 0,
    line: 1,
    items: [{ key: "work", locator: "" }],
    sentence,
    before: "",
    quotes: [],
  },
  item: 0,
  key: "work",
  label,
  source: null,
});

describe.skipIf(!KEY)("the model's verdicts on the test set", () => {
  it(
    "gives the expected verdict, and never calls a sentence supported that its source speaks against",
    async () => {
      // As the server asks: once more when the answer isn't the form.
      const judge = async (cited: Cited, passages: Passage[]): Promise<Judgement> => {
        for (let tries = 0; tries < 2; tries++) {
          const { content } = await send(verdictMessages(cited, passages));
          const judged = readVerdict(content, passages);
          if (judged) return judged;
        }
        throw new Error("Unreadable");
      };
      const rows: { expected: string; got: string; sentence: string }[] = [];
      let index = 0;
      for (const source of VERDICT_SOURCES) {
        // The model reads every passage of the work, as it reads the closest ones in the apps.
        const passages: Passage[] = source.passages.map((passage, at) => ({
          n: at + 1,
          page: at + 1,
          text: passage.text,
        }));
        for (const passage of source.passages) {
          for (const [expected, sentence] of Object.entries(passage.claims)) {
            const cited = citedOf(source.label, sentence, index++);
            const got = await judge(cited, passages).then(
              (judged: Judgement) => judged.verdict,
              () => "unreadable",
            );
            rows.push({ expected, got, sentence });
          }
        }
      }
      const wrong = rows.filter((row) => row.got !== row.expected);
      console.table(wrong);
      console.log(
        `${MODEL}: ${rows.length - wrong.length} of ${rows.length} verdicts as expected`,
      );
      expect(
        rows.filter((row) => row.expected === "otherwise" && row.got === "supported"),
      ).toEqual([]);
      expect((rows.length - wrong.length) / rows.length).toBeGreaterThanOrEqual(RIGHT);
    },
    10 * 60_000,
  );
});
