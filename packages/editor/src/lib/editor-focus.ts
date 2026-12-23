import type { Editor } from "@tiptap/core";
import { useEffect, useState } from "react";
import { BLOCKS } from "../editor/blocks";

/** What a phone's bar over the keyboard needs from the editor: its focus, and its blocks. */

/** Runs one of the editor's blocks where the caret is. */
export function runBlock(editor: Editor, id: string): void {
  const block = BLOCKS.find((item) => item.id === id);
  if (block) block.run(editor.chain().focus()).run();
}

/** Turns the text into one of the editor's blocks, or back into plain text when it is one. */
export function toggleBlock(editor: Editor, id: string): void {
  const block = BLOCKS.find((item) => item.id === id);
  runBlock(editor, block?.isActive?.(editor) ? "text" : id);
}

/**
 * Opens the list of works to cite, or of pages to link to, after the caret or the selected text.
 * The text stays, and `@` gets the space before it that it needs to open the list.
 */
export function startMention(editor: Editor, id: "citation" | "page-link"): void {
  const block = BLOCKS.find((item) => item.id === id);
  if (!block) return;
  const { $to, to } = editor.state.selection;
  const at = $to.parentOffset;
  const before = $to.parent.textBetween(Math.max(0, at - 1), at, "", "\ufffc");
  const chain = editor.chain().focus().setTextSelection(to);
  if (id === "citation" && before && !/[\s([]/.test(before))
    chain.command(({ tr }) => Boolean(tr.insertText(" ")));
  block.run(chain).run();
}

/** Redraws whoever reads the editor as it changes; tells whether it has the focus. */
export function useEditorFocus(editor: Editor | null): boolean {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const tick = () => setTick((n) => n + 1);
    editor.on("transaction", tick);
    editor.on("focus", tick);
    editor.on("blur", tick);
    return () => {
      editor.off("transaction", tick);
      editor.off("focus", tick);
      editor.off("blur", tick);
    };
  }, [editor]);
  return editor?.isFocused ?? false;
}

/** A field that opens the keyboard. */
const TEXT_FIELD =
  "textarea, input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=button])";

/** Whether a field inside one of the page's blocks has the focus, such as a learning goal. */
export function useFieldFocus(editor: Editor | null): boolean {
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!editor) return;
    const page = editor.view.dom;
    const look = (event: FocusEvent) => {
      const at = event.type === "focusin" ? event.target : event.relatedTarget;
      setFocused(at instanceof Element && page.contains(at) && at.matches(TEXT_FIELD));
    };
    page.addEventListener("focusin", look);
    page.addEventListener("focusout", look);
    return () => {
      page.removeEventListener("focusin", look);
      page.removeEventListener("focusout", look);
    };
  }, [editor]);
  return focused;
}
