// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WritingChecks, type SendGrammar } from "./checks";
import type { Language } from "./languages";
import { WritingStore } from "./settings";

const lists = import.meta.glob<string>("../lists/*.txt", {
  query: "?raw",
  import: "default",
});
const load = (language: Language) => lists[`../lists/${language}.txt`]();
const block = (text: string, placeholders: { from: number; to: number }[] = []) => ({
  text,
  placeholders,
});

let store: WritingStore;
const checks = (send?: SendGrammar) => new WritingChecks(store, "thesis", load, send);
const wrong = async (checker: WritingChecks, ...texts: string[]) =>
  (await checker.spelling(texts.map((text) => block(text)))).map((issues) =>
    issues.map(({ word }) => word),
  );

const ENGLISH =
  "Welcome to the module. Say who it is for, how long it takes and how it is graded.";
const DUTCH =
  "De onderzoeksvraag van deze scriptie is hoe de slaapduur van studenten verandert.";

beforeEach(() => {
  localStorage.clear();
  store = new WritingStore("test", true);
  store.set({ languages: ["en", "nl"] });
});

describe("spelling", () => {
  it("checks each paragraph in its own language", async () => {
    expect(await wrong(checks(), ENGLISH, DUTCH)).toEqual([[], []]);
    expect(
      await wrong(
        checks(),
        "You recieve the list.",
        "Dit is een onderzeok naar slaap.",
      ),
    ).toEqual([["recieve"], ["onderzeok"]]);
  });

  it("checks a heading in the language of the page", async () => {
    const [, heading] = checks().languagesOf([block(DUTCH), block("Methode")]);
    expect(heading).toEqual({ language: "nl", sure: false });
  });

  it("takes a short text's words in any language you write in", async () => {
    expect(await wrong(checks(), DUTCH, "Open tasks", "Opne taskz")).toEqual([
      [],
      [],
      ["Opne", "taskz"],
    ]);
  });

  it("leaves a paragraph in a language that isn't turned on", async () => {
    const french = "Je ne sais pas ce que vous avez fait avec les livres de la maison.";
    expect(await wrong(checks(), ENGLISH, french)).toEqual([[], []]);
    expect(checks().languagesOf([block(french)])).toEqual([null]);
    store.set({ languages: ["en"] });
    expect(checks().languagesOf([block(DUTCH)])).toEqual([null]);
  });

  it("keeps to one language when told to", async () => {
    store.setLanguage("nl");
    const [words] = await wrong(checks(), ENGLISH);
    expect(words).toContain("graded");
    store.setLanguage("de");
    expect(store.get().languages).toEqual(["en", "nl", "de"]);
  });

  it("suggests the likeliest word first", async () => {
    const checker = checks();
    const [[issue]] = await checker.spelling([block("You recieve the list.")]);
    expect(checker.suggest(issue)[0]).toBe("receive");
  });

  it("learns words, and ignores words in one project", async () => {
    const checker = checks();
    const text = "This is what Kahnemann and the Zeigarnikk effect say about it.";
    expect(await wrong(checker, text)).toEqual([["Kahnemann", "Zeigarnikk"]]);
    checker.addWord("Kahnemann");
    checker.ignore("Zeigarnikk");
    expect(await wrong(checker, text)).toEqual([[]]);
    const other = new WritingChecks(store, "other", load);
    expect(await wrong(other, text)).toEqual([["Zeigarnikk"]]);
    expect(new WritingStore("test", true).get().words).toEqual(["kahnemann"]);
  });

  it("knows the words of research and the web", async () => {
    const text = "The timeline of the preregistered dataset is on our website.";
    expect(await wrong(checks(), text)).toEqual([[]]);
  });

  it("checks nothing when spelling is off", async () => {
    store.set({ spelling: false });
    expect(await wrong(checks(), "You recieve the list.")).toEqual([[]]);
  });
});

describe("grammar", () => {
  const answer = (matches: object[]) =>
    Promise.resolve({ status: 200, body: JSON.stringify({ matches }) });
  const match = (offset: number, length: number, id = "HE_VERB_AGR") => ({
    offset,
    length,
    message: "Did you mean something else?",
    replacements: [{ value: "goes" }],
    rule: { id, category: { name: "Grammar" } },
  });

  it("asks per language, once per paragraph", async () => {
    const send = vi.fn<SendGrammar>(({ language }) =>
      answer(language === "nl" ? [] : [match(3, 2)]),
    );
    const checker = checks(send);
    const blocks = [block("He go to the school with me."), block(DUTCH)];
    const found = await checker.grammar(blocks);
    expect(found?.map((issues) => issues.length)).toEqual([1, 0]);
    expect(send.mock.calls.map(([fields]) => fields.language.slice(0, 2))).toEqual([
      "en",
      "nl",
    ]);
    await checker.grammar(blocks);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("leaves out rules turned off and issues about a placeholder", async () => {
    const checker = checks(() => answer([match(0, 2), match(6, 3, "OTHER")]));
    const text = block("He go [1] to the school with me.", [{ from: 6, to: 9 }]);
    expect((await checker.grammar([text]))?.[0]).toHaveLength(1);
    checker.turnOffRule("HE_VERB_AGR");
    expect((await checker.grammar([text]))?.[0]).toHaveLength(0);
  });

  it("sends nothing while it is off or without an account", async () => {
    const send = vi.fn<SendGrammar>(() => answer([]));
    store.set({ grammar: false });
    expect(await checks(send).grammar([block(ENGLISH)])).toEqual([[]]);
    expect(send).not.toHaveBeenCalled();
    store.set({ grammar: true });
    expect(checks().grammarOn).toBe(false);
  });

  it("stops asking when signed out, and waits after a failure", async () => {
    const send = vi.fn<SendGrammar>(() => Promise.resolve({ status: 401, body: "" }));
    const checker = checks(send);
    expect(await checker.grammar([block(ENGLISH)])).toBeNull();
    expect(checker.grammarOn).toBe(false);
    const busy = vi.fn<SendGrammar>(() => Promise.resolve({ status: 429, body: "" }));
    const waiting = checks(busy);
    expect(await waiting.grammar([block(ENGLISH)])).toBeNull();
    expect(await waiting.grammar([block(ENGLISH)])).toBeNull();
    expect(busy).toHaveBeenCalledTimes(1);
  });
});
