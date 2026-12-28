import type { Editor, JSONContent } from "@tiptap/core";
import type { Sentence } from "../lib/workspace";

/** What a chart's test found, as text in a page, with letters such as t and p in italics. */
const inText = (sentence: Sentence): JSONContent[] =>
  sentence.map(({ text, italic }) => ({
    type: "text",
    text,
    ...(italic ? { marks: [{ type: "italic" }] } : {}),
  }));

/** The same, as a paragraph of its own under the chart. */
export const paragraphOf = (sentence: Sentence): JSONContent => ({
  type: "paragraph",
  content: inText(sentence),
});

/** Spaces that keep a letter and its number on one line may have become plain ones. */
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");
const textOf = (sentence: Sentence) =>
  plain(sentence.map(({ text }) => text).join("")).trim();

/** Where a page has the sentence, word for word: the last place, if it is there more often. */
function placeOf(editor: Editor, sentence: Sentence) {
  const said = textOf(sentence);
  const { doc } = editor.state;
  let place: { from: number; to: number } | null = null;
  if (said)
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      // One sign for each thing in the line that isn't text, so that places in it stay right.
      const at = plain(
        node.textBetween(0, node.content.size, "\ufffc", "\ufffc"),
      ).lastIndexOf(said);
      if (at < 0) return false;
      const from = pos + 1 + at;
      const to = from + said.length;
      if (plain(doc.textBetween(from, to)) === said) place = { from, to };
      return false;
    });
  return place as { from: number; to: number } | null;
}

/** Whether a page still says it, word for word. */
export const saysSentence = (editor: Editor, sentence: Sentence): boolean =>
  placeOf(editor, sentence) !== null;

/** Puts the new sentence where the old one is. False when someone wrote it in other words. */
export function replaceSentence(
  editor: Editor,
  before: Sentence,
  after: Sentence,
): boolean {
  const place = placeOf(editor, before);
  if (!place) return false;
  const { schema, tr } = editor.state;
  tr.replaceWith(
    place.from,
    place.to,
    inText(after).map((piece) => schema.nodeFromJSON(piece)),
  );
  editor.view.dispatch(tr);
  return true;
}

/** Whether two sentences say the same, with the same numbers. */
export const isSame = (one: Sentence, other: Sentence): boolean =>
  textOf(one) === textOf(other);
