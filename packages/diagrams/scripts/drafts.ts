/// <reference types="node" />
/**
 * Asks the real model to draw ten methods and to make a change in each, and writes a page to look
 * at what came of it: `MISTRAL_API_KEY=… pnpm --filter @scholarkit/diagrams drafts`. A run costs
 * about 20 cents. `DRAFTS_MODEL` tries another model, and `DRAFTS_BASE_URL` another server like Mistral's.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { AssistantReply, SendTurn } from "@scholarkit/assistant";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DiagramChat } from "../src/ask/chat";
import { TRIALS } from "../src/draft/trials";
import { EMPTY, type Drawing } from "../src/model";
import { toSvg } from "../src/picture";
import { readFontsFromDisk } from "../src/test-fonts";

const KEY = process.env.MISTRAL_API_KEY;
const MODEL = process.env.DRAFTS_MODEL ?? "mistral-large-latest";
const SERVER = process.env.DRAFTS_BASE_URL ?? "https://api.mistral.ai/v1";
/** Euros for a million tokens, as the server counts them for this model. */
const [READ, WRITTEN] = [0.595, 1.785];

const of = (name: string) => TRIALS[name]!.text;
const TEXTS: Record<string, { text: string; then: string }> = {
  "Participant flow": {
    text: of("trial"),
    then: "Put the drop-outs beside the groups",
  },
  "Coding interviews": { text: of("interviews"), then: "Let it go from left to right" },
  "Lab samples, in lanes": {
    text: of("lanes"),
    then: "The courier also signs for the box before leaving",
  },
  "Research model": { text: of("model"), then: "Add age as a control for burnout" },
  "Project phases": {
    text: of("phases"),
    then: "Add a pilot with 10 respondents before the test in phase 2",
  },
  "Literature review, with a sum that is off": {
    text: "We searched Scopus (n = 640) and PsycINFO (n = 515). After removing 201 duplicates we screened 950 titles and abstracts, and excluded 812. We read 138 full texts. Of these, 41 had no control group, 37 weren't in English and 9 couldn't be retrieved. We included 52 studies in the review and 31 of them in the meta-analysis.",
    then: "Split the first step in two: one for each database",
  },
  "Dutch text": {
    text: "Leerlingen uit zes klassen (n = 148) maakten eerst een voortoets. Daarna loten we per klas: drie klassen kregen les met het nieuwe materiaal en drie klassen volgden de gewone lessen. Na vier weken maakten alle leerlingen de natoets. Twaalf leerlingen waren ziek tijdens de natoets en vielen af. Zes weken later volgde een uitgestelde toets.",
    then: "Zet erbij dat de docenten vooraf een training kregen",
  },
  "Fieldwork, without numbers": {
    text: "I spent a year in the harbor as a participant observer. Field notes were written the same evening and read every month with a colleague from outside the project. What puzzled us became questions for the next month of fieldwork. When no new puzzles came up, I wrote the first chapter and gave it to three of the dockworkers, whose comments went back into the text.",
    then: "What is missing in this diagram if I want to show it to my supervisor?",
  },
  "Vague text": {
    text: "Participants were recruited online, filled in some questionnaires and were then split up. Some of them got the training. We measured them again and compared the groups.",
    then: "There were 60 participants",
  },
  "A long protocol": {
    text: "Session 1: the participant reads the information letter and signs the consent form with the research assistant. If they don't sign, the session ends and they are paid for their travel. The assistant attaches the EEG cap and checks the impedance; when it is above 10 kΩ, the electrodes are filled again. The participant does a practice block of 20 trials. If fewer than 15 are correct, the practice block is repeated once; after a second failure the participant is excluded. Then follow four blocks of 120 trials with a break of 3 minutes after each. Session 2 takes place after one week. The participant does a recognition test of 80 words, fills in the sleep questionnaire and is debriefed. The data manager copies both recordings to the server on the same day and deletes them from the lab computer once the checksum is the same.",
    then: "Make lanes for who does what",
  },
};

interface Result {
  name: string;
  text: string;
  then: string;
  pictures: string[];
  answers: string[];
  flags: string[][];
  steps: string[][];
  tokens: { read: number; written: number };
}
const results: Result[] = [];

const model =
  (tokens: Result["tokens"]): SendTurn =>
  async (messages, tools, onText) => {
    const response = await fetch(`${SERVER}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, messages, tools, max_tokens: 4096 }),
    });
    if (!response.ok)
      throw new Error(
        `The model answered ${response.status}: ${await response.text()}`,
      );
    const { choices, usage } = (await response.json()) as {
      choices: { message: { content: string | null; tool_calls?: Call[] | null } }[];
      usage: { prompt_tokens: number; completion_tokens: number };
    };
    tokens.read += usage.prompt_tokens;
    tokens.written += usage.completion_tokens;
    const { content, tool_calls: calls } = choices[0]!.message;
    if (content) onText(content);
    const tool_calls = (calls ?? []).map(
      ({ id, function: { name, arguments: args } }) => ({
        id,
        type: "function" as const,
        function: {
          name,
          arguments: typeof args === "string" ? args : JSON.stringify(args),
        },
      }),
    );
    const reply: AssistantReply = { role: "assistant", content: content ?? "" };
    return tool_calls.length ? { ...reply, tool_calls } : reply;
  };
interface Call {
  id: string;
  function: { name: string; arguments: unknown };
}

const safe = (text: string) =>
  text.replace(/[&<>]/g, (one) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[one]!);

function page(): string {
  const parts = results.map((one) => {
    const { read, written } = one.tokens;
    const cost = ((read * READ + written * WRITTEN) / 10_000).toFixed(2);
    const asked = [one.text, one.then].map((question, i) => {
      const flags = one.flags[i]!.map((flag) => `<li>${safe(flag)}</li>`).join("");
      return `<section><p class=q>${safe(question)}</p>${one.pictures[i]}<p>${safe(one.answers[i]!)}</p><p class=s>${safe(one.steps[i]!.join(" · "))}</p>${flags && `<ul>${flags}</ul>`}</section>`;
    });
    return `<h2>${safe(one.name)} <small>${read} + ${written} tokens, ${cost} cents</small></h2><div>${asked.join("")}</div>`;
  });
  return `<!doctype html><meta charset=utf-8><title>Drafts by ${MODEL}</title><style>body{font:15px/1.5 system-ui;margin:32px}small,.s{color:#777;font-weight:400;font-size:13px}div{display:grid;grid-template-columns:1fr 1fr;gap:32px}svg{max-width:100%;height:auto;max-height:640px}.q{background:#f4f4f5;padding:10px 14px;border-radius:10px}li{color:#a14a00}h2{margin-top:48px}</style><h1>Drafts by ${MODEL}</h1>${parts.join("")}`;
}

describe.skipIf(!KEY).concurrent("drafts by the real model", () => {
  beforeAll(readFontsFromDisk);
  it.each(Object.entries(TEXTS))("%s", async (name, { text, then }) => {
    const tokens = { read: 0, written: 0 };
    let sheet: Drawing = EMPTY;
    const chat = new DiagramChat({
      drawing: () => sheet,
      selected: () => new Set(),
      apply: (next) => (sheet = next),
    });
    chat.use({ send: () => model(tokens) });
    const result: Result = {
      ...{ name, text, then, tokens },
      ...{ pictures: [], answers: [], flags: [], steps: [] },
    };
    results.push(result);
    for (const question of [text, then]) {
      await chat.ask(question);
      const last = chat.entries().at(-1)!;
      if (last.kind !== "assistant") throw new Error("No answer");
      if (last.status === "failed") throw last.error;
      result.pictures.push(await toSvg(sheet, { source: false }));
      result.answers.push(last.text);
      result.steps.push(last.steps.map(({ label }) => label));
      const flags = last.attachments.flatMap((card) => card.flags);
      result.flags.push(
        flags.map(
          ({ words, unknown }) =>
            `${words}: ${unknown.join(", ") || "words not found"}`,
        ),
      );
    }
    expect(sheet.items.length).toBeGreaterThan(2);
  });
  afterAll(() => {
    const folder = resolve(import.meta.dirname, "../drafts.local");
    mkdirSync(folder, { recursive: true });
    const order = Object.keys(TEXTS);
    results.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
    writeFileSync(resolve(folder, "index.html"), page());
    console.info(`\nLook at the drafts in ${resolve(folder, "index.html")}`);
  });
});

it.runIf(!KEY)("needs a key", () => {
  throw new Error(
    "Set MISTRAL_API_KEY to a key of Mistral: this asks the real model and costs about 20 cents.",
  );
});
