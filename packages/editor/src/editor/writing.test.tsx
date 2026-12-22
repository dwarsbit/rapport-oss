// @vitest-environment happy-dom
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { yamlFrontmatter } from "@codemirror/lang-yaml";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { MenuItem } from "@scholarkit/menu";
import { WritingChecks, WritingStore, type SendGrammar } from "@scholarkit/writing";
import { Editor } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writingEntries } from "../lib/writing";
import { markdownBlocks, writingInMarkdown } from "../lib/writing-codemirror";
import { documentExtensions } from "./extensions";
import { createWritingController, Writing, writingBlocks } from "./writing";

// A small list, as scripts/lists.mjs of the writing package packs it.
const WORDS = "0a\n0he\n0list\n0receive\n0the\n0you\n0go\n\n0zebra\n";
let store: WritingStore;
const checksOf = (send?: SendGrammar) =>
  new WritingChecks(store, "thesis", () => Promise.resolve(WORDS), send);

const open: Array<{ destroy(): void }> = [];
beforeEach(() => {
  localStorage.clear();
  store = new WritingStore("test", true);
  store.set({ languages: ["en"] });
});
afterEach(() => {
  for (const editor of open.splice(0)) editor.destroy();
});

function editorWith(content: string, checks?: WritingChecks) {
  const controller = createWritingController();
  controller.set(checks);
  const editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [...documentExtensions(), Writing.configure(controller.options)],
    content,
    contentType: "markdown",
  });
  open.push(editor);
  const marked = (kind = "spelling") =>
    [...editor.view.dom.querySelectorAll(`.writing-${kind}`)].map((e) => e.textContent);
  return { editor, controller, marked };
}

function sourceWith(doc: string, checks: WritingChecks) {
  const view = new EditorView({
    parent: document.body.appendChild(document.createElement("div")),
    state: EditorState.create({
      doc,
      extensions: [
        yamlFrontmatter({ content: markdown({ base: markdownLanguage }) }),
        writingInMarkdown(checks),
      ],
    }),
  });
  open.push(view);
  return {
    view,
    marked: () =>
      [...view.dom.querySelectorAll(".writing-spelling")].map((e) => e.textContent),
  };
}

const labels = (items: MenuItem[]) =>
  items.map((item) =>
    item === "separator" ? "-" : "note" in item ? item.note : item.label,
  );
const pick = (items: MenuItem[], label: string) => {
  const item = items.find(
    (one) => typeof one === "object" && "label" in one && one.label === label,
  );
  if (item && typeof item === "object" && "label" in item) item.onSelect?.();
};

const LT_ANSWER = {
  status: 200,
  body: JSON.stringify({
    matches: [
      {
        offset: 3,
        length: 2,
        message: "Use a third-person verb with “he”.",
        replacements: [{ value: "goes" }],
        rule: { id: "HE_VERB_AGR", category: { name: "Grammar" } },
      },
    ],
  }),
};

describe("blocks", () => {
  it("reads a page's text, without code, math and citations", () => {
    const { editor } = editorWith(
      "# The list\n\nYou `npm` receive $x^2$ **the** list\n\n```js\nconst recieve = 1;\n```\n",
    );
    expect(writingBlocks(editor.state.doc).map(({ text }) => text)).toEqual([
      "The list",
      "You X receive X the list",
    ]);
  });

  it("reads the same from Markdown", () => {
    const state = EditorState.create({
      doc: "---\ntitle: Recieve\n---\n# The list\n\nYou `npm` receive $x^2$ **the** [list](https://a.org/b)\n\n```js\nconst recieve = 1;\n```\n\n| a | the |\n| - | - |\n| you | *he* |\n",
      extensions: yamlFrontmatter({ content: markdown({ base: markdownLanguage }) }),
    });
    expect(markdownBlocks(state).map(({ text }) => text.trim())).toEqual([
      "The list",
      "You X receive X the list",
      "a",
      "the",
      "you",
      "he",
    ]);
  });
});

describe("in the blocks", () => {
  it("underlines what isn't in the dictionary, until you add it", async () => {
    const checks = checksOf();
    const { marked } = editorWith("You recieve the list", checks);
    await vi.waitFor(() => expect(marked()).toEqual(["recieve"]));
    checks.addWord("recieve");
    await vi.waitFor(() => expect(marked()).toEqual([]));
  });

  it("waits with the word you are typing until the caret leaves it", async () => {
    const { editor, marked } = editorWith("You", checksOf());
    editor.commands.insertContentAt(4, " recieve");
    editor.commands.setTextSelection(12);
    editor.view.dispatch(editor.state.tr.insertText("x", 12));
    await new Promise((done) => setTimeout(done, 500));
    expect(marked()).toEqual([]);
    editor.commands.setTextSelection(1);
    await vi.waitFor(() => expect(marked()).toEqual(["recievex"]));
  });

  it("starts and stops with the app's checks", async () => {
    const { controller, marked } = editorWith("You recieve the list");
    controller.set(checksOf());
    await vi.waitFor(() => expect(marked()).toEqual(["recieve"]));
    controller.set(undefined);
    expect(marked()).toEqual([]);
  });

  it("shows what LanguageTool says", async () => {
    const { marked } = editorWith(
      "He go",
      checksOf(() => Promise.resolve(LT_ANSWER)),
    );
    await vi.waitFor(() => expect(marked("grammar")).toEqual(["go"]), 3000);
  });
});

describe("in Markdown mode", () => {
  it("underlines words, not the syntax around them", async () => {
    const { marked } = sourceWith(
      "---\ntitle: Recieve\n---\nYou **recieve** `teh` list\n",
      checksOf(),
    );
    await vi.waitFor(() => expect(marked()).toEqual(["recieve"]));
  });
});

describe("the menu", () => {
  it("offers corrections, the dictionary and the project", async () => {
    const checks = checksOf();
    const [[issue]] = await checks.spelling([
      { text: "You Recieve", placeholders: [] },
    ]);
    const correct = vi.fn();
    const entries = writingEntries(checks, issue, correct);
    expect(labels(entries)).toEqual([
      "Receive",
      "-",
      "Add “Recieve” to dictionary",
      "Ignore in this project",
      "Spelling language",
    ]);
    pick(entries, "Receive");
    expect(correct).toHaveBeenCalledWith("Receive");
    pick(entries, "Ignore in this project");
    expect(store.ignoredIn("thesis")).toEqual(["recieve"]);
  });

  it("shows a grammar issue with its corrections", async () => {
    const checks = checksOf(() => Promise.resolve(LT_ANSWER));
    const found = await checks.grammar([{ text: "He go", placeholders: [] }]);
    const entries = writingEntries(checks, found![0][0], vi.fn());
    expect(labels(entries)).toEqual([
      "Use a third-person verb with “he”.",
      "goes",
      "-",
      "Turn off this rule",
      "Spelling language",
    ]);
    pick(entries, "Turn off this rule");
    expect(store.get().offRules).toEqual(["HE_VERB_AGR"]);
  });

  it("switches the language, or the check off", () => {
    const checks = checksOf();
    const [submenu] = writingEntries(checks, null, vi.fn());
    const items =
      typeof submenu === "object" && "label" in submenu ? submenu.items! : [];
    pick(items, "Nederlands");
    expect(store.get().language).toBe("nl");
    pick(items, "Don't check spelling");
    expect(store.get().spelling).toBe(false);
  });
});
