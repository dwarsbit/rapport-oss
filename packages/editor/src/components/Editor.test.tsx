// @vitest-environment happy-dom
import type { Editor as TiptapEditor } from "@tiptap/core";
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startMention, toggleBlock } from "../lib/editor-focus";
import { Editor } from "./Editor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});

/** Marks made in Rapport, as they come into an item's notes. */
const MARKS =
  "- [00:03](Recording%2022%20dec%2C%2020%2040.transcript.md#t=00:02&highlight=64cpkz)\n" +
  "- [00:06](Recording%2022%20dec%2C%2020%2040.transcript.md#t=00:02&highlight=64cpkz)\n";

function mount(markdown: string, placeholder?: string, phone?: boolean) {
  const onChange = vi.fn();
  const editorRef = createRef<TiptapEditor>() as React.RefObject<TiptapEditor | null>;
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() =>
    root!.render(
      <Editor
        markdown={markdown}
        onChange={onChange}
        editorRef={editorRef}
        placeholder={placeholder}
        phone={phone}
      />,
    ),
  );
  return { onChange, editor: editorRef.current!, container };
}

describe("Editor", () => {
  it("doesn't report its own empty line under a list as an edit", () => {
    const { onChange, editor } = mount(MARKS);
    act(() => editor.view.dispatch(editor.state.tr.setMeta("anything", true)));
    expect(editor.state.doc.lastChild?.type.name).toBe("paragraph");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the links to a transcript as written when a label is added after one", () => {
    const { onChange, editor } = mount(MARKS);
    act(() => {
      const end = editor.state.doc.firstChild!.firstChild!.nodeSize - 1;
      editor.view.dispatch(
        editor.state.tr.insert(end, editor.schema.text(" Good opening")),
      );
    });
    expect(onChange).toHaveBeenLastCalledWith({
      markdown: MARKS.replace("64cpkz)\n", "64cpkz) Good opening\n").trimEnd(),
    });
  });

  it("shows no toolbar over selected text and no block handle on a phone", async () => {
    const select = async (phone: boolean) => {
      const { editor } = mount("Some words to select", undefined, phone);
      await act(async () => {
        editor.view.dom.focus();
        editor.commands.setTextSelection({ from: 1, to: 5 });
        await new Promise((done) => setTimeout(done, 400));
      });
      const shown = [".selection-toolbar", ".block-handle"].map((part) =>
        Boolean(document.querySelector(part)),
      );
      act(() => root?.unmount());
      document.body.innerHTML = "";
      return shown;
    };
    expect(await select(false)).toEqual([true, true]);
    expect(await select(true)).toEqual([false, false]);
  });

  it("turns text into a list and back with the same button", () => {
    const { editor } = mount("Some words");
    for (const id of ["bulleted-list", "numbered-list", "to-do", "quote"]) {
      act(() => toggleBlock(editor, id));
      expect(editor.state.doc.firstChild?.type.name).not.toBe("paragraph");
      act(() => toggleBlock(editor, id));
      expect(editor.state.doc.firstChild?.type.name).toBe("paragraph");
      expect(editor.state.doc.textContent).toBe("Some words");
    }
  });

  it("starts a citation or a page link after the text, which stays", () => {
    const { editor } = mount("Some words");
    const start = (id: "citation" | "page-link", from: number, to: number) => {
      act(() => {
        editor.commands.setTextSelection({ from, to });
        startMention(editor, id);
      });
      const text = editor.state.doc.textContent;
      act(() => void editor.commands.undo());
      return text;
    };
    expect(start("citation", 5, 5)).toBe("Some @ words");
    expect(start("citation", 6, 6)).toBe("Some @words");
    expect(start("citation", 1, 5)).toBe("Some @ words");
    expect(start("page-link", 1, 5)).toBe("Some[[ words");
  });

  it("says what an empty page is for", () => {
    const { container } = mount("", "Your notes on this item");
    expect(container.querySelector("[data-placeholder]")).toHaveProperty(
      "dataset.placeholder",
      "Your notes on this item",
    );
  });
});
