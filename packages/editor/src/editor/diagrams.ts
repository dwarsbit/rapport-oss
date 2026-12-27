import type { Editor } from "@tiptap/core";
import type { Workspace } from "../lib/workspace";
import { insertFiles, picturesOn } from "./media";

/** Asks the editor with the keyboard for a new diagram: the Diagram block of the slash menu. */
export const NEW_DIAGRAM = "cursive:new-diagram";

/**
 * Draws a new diagram in the app's diagram editor and puts it on the page as a picture, where the
 * selection ends. With a `text`, the assistant starts by drawing that.
 */
export async function newDiagram(
  editor: Editor,
  { active, diagrams }: Pick<Workspace, "active" | "diagrams">,
  text?: string,
): Promise<void> {
  const made = await diagrams?.create(text);
  if (editor.isDestroyed) return;
  if (!made) return void editor.commands.focus();
  // Where that is now: a co-author may have written above it in the meantime.
  insertFiles(editor, picturesOn(active, [made]), editor.state.selection.to);
}
