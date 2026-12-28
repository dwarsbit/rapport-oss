import { Extension, type Editor } from "@tiptap/core";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/**
 * Marks on words that a check found in the page, drawn under the text without changing it. The
 * check reads the page's Markdown and the page has blocks, so a place is named by what stands
 * there and by how many of the same come before it, and found again block by block.
 */
export interface TextMark {
  said: string;
  nth: number;
  tone: "bad" | "warn";
  selected: boolean;
}

/** Finds the places in a paragraph's text, in which an equation stands as `$…$`. */
export type FindPlaces = (text: string) => { from: number; to: number; said: string }[];

interface MarksState {
  find: FindPlaces;
  marks: TextMark[];
  decorations: DecorationSet;
}

const marksKey = new PluginKey<MarksState>("textMarks");

function placesIn(doc: ProseNode, find: FindPlaces) {
  const seen = new Map<string, number>();
  const found: { said: string; nth: number; from: number; to: number }[] = [];
  doc.descendants((block, pos) => {
    if (!block.isTextblock) return true;
    if (block.type.spec.code) return false;
    let text = "";
    // Where each character of the text starts and ends in the page.
    const starts: number[] = [];
    const ends: number[] = [];
    block.forEach((child, offset) => {
      const start = pos + 1 + offset;
      const piece = child.isText
        ? child.text!
        : child.type.name === "inlineMath"
          ? `$${String(child.attrs.latex ?? "")}$`
          : child.type.name === "hardBreak"
            ? " "
            : "\uFFFC";
      for (let i = 0; i < piece.length; i++) {
        starts.push(child.isText ? start + i : start);
        ends.push(child.isText ? start + i + 1 : start + child.nodeSize);
      }
      text += piece;
    });
    for (const { from, to, said } of find(text)) {
      const nth = seen.get(said) ?? 0;
      seen.set(said, nth + 1);
      found.push({ said, nth, from: starts[from]!, to: ends[to - 1]! });
    }
    return false;
  });
  return found;
}

function decorate(doc: ProseNode, find: FindPlaces, marks: TextMark[]): DecorationSet {
  if (!marks.length) return DecorationSet.empty;
  return DecorationSet.create(
    doc,
    placesIn(doc, find).flatMap(({ said, nth, from, to }) => {
      const mark = marks.find((one) => one.said === said && one.nth === nth);
      return mark
        ? Decoration.inline(from, to, {
            class: `citation-flag citation-flag-${mark.tone}${mark.selected ? " citation-flag-selected" : ""}`,
          })
        : [];
    }),
  );
}

const EMPTY: MarksState = {
  find: () => [],
  marks: [],
  decorations: DecorationSet.empty,
};

/** Draws the marks, and keeps them in step with typing. */
export const TextMarks = Extension.create({
  name: "textMarks",

  addProseMirrorPlugins() {
    return [
      new Plugin<MarksState>({
        key: marksKey,
        state: {
          init: () => EMPTY,
          apply: (tr, state) => {
            const next = tr.getMeta(marksKey) as
              Omit<MarksState, "decorations"> | undefined;
            if (next)
              return next.marks.length
                ? { ...next, decorations: decorate(tr.doc, next.find, next.marks) }
                : EMPTY;
            if (!tr.docChanged || !state.marks.length) return state;
            return {
              ...state,
              decorations: decorate(tr.doc, state.find, state.marks),
            };
          },
        },
        props: { decorations: (state) => marksKey.getState(state)?.decorations },
      }),
    ];
  },
});

/** Shows these marks on the page; none takes them away. */
export function setTextMarks(
  editor: Editor,
  find: FindPlaces,
  marks: TextMark[],
): void {
  if (editor.isDestroyed) return;
  if (!marks.length && !marksKey.getState(editor.state)?.marks.length) return;
  editor.view.dispatch(
    editor.state.tr.setMeta(marksKey, { find, marks }).setMeta("addToHistory", false),
  );
}

/** Scrolls to a place and puts the cursor after it. False when the page doesn't have it. */
export function showText(
  editor: Editor,
  find: FindPlaces,
  said: string,
  nth: number,
): boolean {
  if (editor.isDestroyed) return false;
  const place = placesIn(editor.state.doc, find).find(
    (one) => one.said === said && one.nth === nth,
  );
  if (!place) return false;
  editor.view.dispatch(
    editor.state.tr
      .setSelection(TextSelection.create(editor.state.doc, place.to))
      .setMeta("addToHistory", false),
  );
  const { node } = editor.view.domAtPos(place.from);
  (node instanceof Element ? node : node.parentElement)?.scrollIntoView?.({
    block: "center",
  });
  return true;
}
