// @vitest-environment happy-dom
import type { Editor as TiptapEditor } from "@tiptap/core";
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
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

function mount(markdown: string, placeholder?: string) {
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

  it("says what an empty page is for", () => {
    const { container } = mount("", "Your notes on this item");
    expect(container.querySelector("[data-placeholder]")).toHaveProperty(
      "dataset.placeholder",
      "Your notes on this item",
    );
  });
});
