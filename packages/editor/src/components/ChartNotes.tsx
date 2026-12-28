import type { Editor } from "@tiptap/core";
import { t } from "@scholarkit/i18n";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  isSame,
  paragraphOf,
  replaceSentence,
  saysSentence,
} from "../editor/chart-sentence";
import type { ChartEdit, Sentence } from "../lib/workspace";
import { TableChanged } from "./TableChanged";

/** What someone still has to look at after the test of a chart gave something else. */
type Left = { is: "reworded"; now: Sentence } | { is: "gone" };

/**
 * Keeps what a page says of a chart's test the same as the chart. A sentence that someone changed
 * stays theirs: then a note says that its numbers are old.
 */
export function useSentence(editor: Editor, getPos: () => number | undefined) {
  const [left, setLeft] = useState<Left | null>(null);
  const add = (sentence: Sentence) => {
    const at = getPos();
    if (at === undefined || editor.isDestroyed) return;
    const size = editor.state.doc.nodeAt(at)?.nodeSize ?? 0;
    editor
      .chain()
      .insertContentAt(at + size, paragraphOf(sentence))
      .run();
  };
  const follow = (change: ChartEdit | null) => {
    if (!change || editor.isDestroyed) return;
    const { before, after } = change;
    setLeft(null);
    if (!before) return void (after && add(after));
    if (!after) return setLeft(saysSentence(editor, before) ? { is: "gone" } : null);
    if (!isSame(before, after) && !replaceSentence(editor, before, after))
      setLeft({ is: "reworded", now: after });
  };
  return { left, follow, add, done: () => setLeft(null) };
}

/** Under a chart: its table changed since, or what the text says of its test has to be looked at. */
export function ChartNotes({
  editor,
  path,
  sentence: { left, follow, add, done },
}: {
  editor: Editor;
  path: string;
  sentence: ReturnType<typeof useSentence>;
}) {
  return (
    <>
      <TableChanged editor={editor} path={path} onUpdated={follow} />
      {left && (
        <div className="chart-changed" role="status" contentEditable={false}>
          {left.is === "gone" ? (
            <TriangleAlert aria-hidden />
          ) : (
            <RefreshCw aria-hidden />
          )}
          <span>
            {left.is === "gone"
              ? t(
                  "This chart has no test anymore. Check the sentence about it in your text.",
                )
              : t(
                  "The test gives other numbers now. Check the sentence about it in your text.",
                )}
          </span>
          <button type="button" onClick={done}>
            {t("Close")}
          </button>
          {left.is === "reworded" && (
            <button
              type="button"
              className="is-primary"
              onClick={() => {
                add(left.now);
                done();
              }}
            >
              {t("Add the new sentence")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
