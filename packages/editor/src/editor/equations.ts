import type { Editor, JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";

/** The math written before `pos` in the page, equations and formulas in a line alike. */
export function equationsBefore(doc: Node, pos: number): string[] {
  const found: string[] = [];
  doc.nodesBetween(0, pos, (node, at) => {
    if (at < pos && (node.type.name === "blockMath" || node.type.name === "inlineMath"))
      found.push(String(node.attrs.latex ?? ""));
  });
  return found.filter((latex) => latex.trim());
}

/**
 * An equation's TeX with `tex` written over the part from `from` to `to`, and where the caret is
 * then, `caret` characters into it. A command that ends in a letter gets a space before another
 * letter, which would otherwise become part of it.
 */
export function writeTex(
  latex: string,
  [from, to]: [from: number, to: number],
  tex: string,
  caret: number,
): { latex: string; caret: number } {
  const after = latex.slice(to);
  const space = /\\[A-Za-z]+$/.test(tex) && /^[A-Za-z]/.test(after) ? " " : "";
  return {
    latex: latex.slice(0, from) + tex + space + after,
    caret: from + caret + (caret === tex.length ? space.length : 0),
  };
}

/**
 * Puts a block under the equation at `pos`, or under the text that a formula stands in, and
 * selects it. Gives false when the page has no equation there anymore.
 */
export function insertBelow(editor: Editor, pos: number, block: JSONContent): boolean {
  const { doc } = editor.state;
  const equation = pos < doc.content.size ? doc.nodeAt(pos) : null;
  if (equation?.type.name !== "blockMath" && equation?.type.name !== "inlineMath")
    return false;
  const at = equation.isInline ? doc.resolve(pos).after() : pos + equation.nodeSize;
  return editor
    .chain()
    .insertContentAt(at, block, { updateSelection: false })
    .setNodeSelection(at)
    .scrollIntoView()
    .run();
}
