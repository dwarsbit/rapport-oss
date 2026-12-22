// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  CitationMarks,
  replaceBeforeCitation,
  setCitationMarks,
  showCitation,
} from "./citation-marks";
import { documentExtensions } from "./extensions";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const PAGE = `To silence an opinion is to assume we cannot be wrong [@mill1859, p. 34]. As Mill puts it, “the evil of silencing an opinion is that it robs the human race” [@mill1859, p. 31].

Truth always wins. [@mill1859, p. 34]`;

function editorFor(markdown: string) {
  const editor = new Editor({
    extensions: [...documentExtensions(), CitationMarks],
    content: markdown,
    contentType: "markdown",
  });
  editors.push(editor);
  return editor;
}

/** The text each mark covers, by its class. */
function marked(editor: Editor) {
  return [...editor.view.dom.querySelectorAll(".citation-flag")]
    .filter((el) => !el.classList.contains("citation-flag-end"))
    .map((el) => [el.textContent, el.className]);
}

describe("the citation check's marks", () => {
  it("marks the sentence a citation ends, also after its period", () => {
    const editor = editorFor(PAGE);
    setCitationMarks(editor, [
      { raw: "[@mill1859, p. 31]", nth: 0, tone: "warn", selected: true },
      { raw: "[@mill1859, p. 34]", nth: 1, tone: "bad", selected: false },
    ]);
    expect(marked(editor)).toEqual([
      [
        "As Mill puts it, “the evil of silencing an opinion is that it robs the human race” ",
        "citation-flag citation-flag-warn citation-flag-selected",
      ],
      ["Truth always wins. ", "citation-flag citation-flag-bad"],
    ]);
    expect(editor.view.dom.querySelectorAll(".citation-flag-end")).toHaveLength(2);
    // Typing keeps the marks; taking them away leaves the page as it was.
    editor.commands.insertContentAt(1, "So: ");
    expect(marked(editor)).toHaveLength(2);
    setCitationMarks(editor, []);
    expect(marked(editor)).toEqual([]);
    expect(editor.getMarkdown()).toContain("So: To silence an opinion");
  });

  it("marks the words since the citation before it, in a sentence with several", () => {
    const editor = editorFor(
      "Berlin called this negative liberty [@berlin1958], and Tocqueville feared the majority [@tocqueville1835]. Both agree [@a] [@b].",
    );
    setCitationMarks(editor, [
      { raw: "[@tocqueville1835]", nth: 0, tone: "gray", selected: false },
      { raw: "[@b]", nth: 0, tone: "warn", selected: false },
    ]);
    expect(marked(editor).map(([text]) => text)).toEqual([
      "and Tocqueville feared the majority ",
      "Both agree ",
      "[@a]",
      " ",
    ]);
  });

  it("selects a citation by how it is written and which one it is", () => {
    const editor = editorFor(PAGE);
    expect(showCitation(editor, "[@mill1859, p. 34]", 1)).toBe(true);
    const { from } = editor.state.selection;
    expect(editor.state.doc.resolve(from).parent.textContent).toContain("Truth always");
    expect(showCitation(editor, "[@mill1859, p. 34]", 2)).toBe(false);
  });

  it("replaces a quote or a sentence before its citation, and nothing when it changed", () => {
    const editor = editorFor(PAGE);
    expect(
      replaceBeforeCitation(
        editor,
        "[@mill1859, p. 31]",
        0,
        "the evil of silencing an opinion is that it robs the human race",
        "the peculiar evil of silencing the expression of an opinion is, that it is robbing the human race",
      ),
    ).toBe(true);
    expect(editor.getMarkdown()).toContain(
      "As Mill puts it, “the peculiar evil of silencing the expression of an opinion is, that it is robbing the human race” [@mill1859, p. 31].",
    );
    expect(
      replaceBeforeCitation(editor, "[@mill1859, p. 34]", 1, "Truth never wins.", "x"),
    ).toBe(false);
    expect(
      replaceBeforeCitation(
        editor,
        "[@mill1859, p. 34]",
        1,
        "Truth always wins.",
        "Truth has a better chance.",
      ),
    ).toBe(true);
    expect(editor.getMarkdown()).toContain(
      "Truth has a better chance. [@mill1859, p. 34]",
    );
  });

  it("replaces a sentence whose period stands after its citation", () => {
    const editor = editorFor("Mill says truth always wins [@mill1859, p. 34].");
    expect(
      replaceBeforeCitation(
        editor,
        "[@mill1859, p. 34]",
        0,
        "Mill says truth always wins.",
        "Mill doubts that truth always wins.",
      ),
    ).toBe(true);
    expect(editor.getMarkdown()).toContain(
      "Mill doubts that truth always wins [@mill1859, p. 34].",
    );
  });
});
