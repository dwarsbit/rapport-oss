// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { afterEach, expect, it, vi } from "vitest";
import { newDiagram } from "./diagrams";
import { documentExtensions } from "./extensions";

let editor: Editor;
afterEach(() => editor.destroy());

it("puts a diagram of selected text under its paragraph, and keeps the text", async () => {
  editor = new Editor({
    extensions: documentExtensions(),
    content: "We assessed 412 students.\n\nThen we wrote.",
    contentType: "markdown",
  });
  editor.commands.setTextSelection({ from: 4, to: 12 });
  const create = vi.fn(async () => ({
    path: "attachments/Study design.figure.svg",
    name: "Study design",
  }));
  const diagrams = { create, edit: () => {}, editing: () => null };
  await newDiagram(editor, { active: "Thesis/Plan.md", diagrams }, "assessed");
  expect(create).toHaveBeenCalledWith("assessed");
  expect(editor.getMarkdown().trim().split("\n\n")).toEqual([
    "We assessed 412 students.",
    "![Study design](../attachments/Study%20design.figure.svg)",
    "Then we wrote.",
  ]);
});
