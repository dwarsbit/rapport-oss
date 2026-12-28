import type { Editor } from "@tiptap/core";
import type { PageTable, Workspace } from "../lib/workspace";
import { paragraphOf } from "./chart-sentence";
import { picturesOn } from "./media";
import { pageTables, tableRows } from "./page-tables";

/** Opens the dialog of Chart with the table at `pos`, and puts the chart under it. */
export async function chartUnder(
  editor: Editor,
  { charts, databases, active }: Pick<Workspace, "charts" | "databases" | "active">,
  pos: number,
  own?: PageTable,
): Promise<void> {
  const node = editor.state.doc.nodeAt(pos);
  if (!charts || !node) return;
  const named = pageTables(editor.state.doc, databases);
  const bare = own ?? tableRows(node);
  // With its caption, when it has one.
  const rows = JSON.stringify(bare.rows);
  const table = named.find((one) => JSON.stringify(one.rows) === rows) ?? bare;
  const made = await charts.create({ table });
  if (!made || editor.isDestroyed) return;
  // Someone may have written above it in the meantime, so we look for the table again.
  const { doc } = editor.state;
  let at = doc.content.size;
  doc.forEach((child, offset) => {
    if (child === node || (offset === pos && child.type === node.type)) {
      at = offset + child.nodeSize;
      const next = doc.childAfter(at).node;
      if (next?.type.name === "tableCaption") at += next.nodeSize;
    }
  });
  const [{ href, alt, sentence }] = picturesOn(active, [made]);
  editor
    .chain()
    .insertContentAt(
      at,
      [
        { type: "image", attrs: { src: href, alt, title: "" } },
        ...(sentence ? [paragraphOf(sentence)] : []),
      ],
      { updateSelection: false },
    )
    .setNodeSelection(at)
    .scrollIntoView()
    .run();
}
