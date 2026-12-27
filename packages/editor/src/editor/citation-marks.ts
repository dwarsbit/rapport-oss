import { Extension, type Editor } from "@tiptap/core";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { writeCitation, type CiteItem } from "../references/reference";

/**
 * Marks for the citation check: the sentences whose citation needs a look,
 * drawn under the text without changing it. The app names each citation as
 * the Markdown writes it and by how many written the same come before it,
 * which is how the check reads the page.
 */
export interface CitationMark {
  /** As the Markdown writes it: `[@mill1859, p. 31]`. */
  raw: string;
  /** How many citations written the same come before it on the page. */
  nth: number;
  tone: "bad" | "warn" | "gray";
  selected: boolean;
  /** Mark the citation alone, not the sentence it backs. */
  alone?: boolean;
}

interface MarksState {
  marks: CitationMark[];
  decorations: DecorationSet;
}

const marksKey = new PluginKey<MarksState>("citationMarks");

/** Where each citation of the page is, with its name for the check. */
function citationsOf(doc: ProseNode) {
  const seen = new Map<string, number>();
  const found: { raw: string; nth: number; pos: number; size: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "citation") return true;
    const raw = writeCitation((node.attrs.items as CiteItem[] | undefined) ?? []);
    const nth = seen.get(raw) ?? 0;
    seen.set(raw, nth + 1);
    found.push({ raw, nth, pos, size: node.nodeSize });
    return false;
  });
  return found;
}

/** Where the sentence a citation ends starts: after the sentence before it, in its own block. */
function sentenceStart(doc: ProseNode, pos: number): number {
  const $pos = doc.resolve(pos);
  const block = $pos.parent;
  const start = $pos.start();
  let text = "";
  const places: number[] = [];
  /** Whether an earlier citation of the block is followed by words: this one then backs those. */
  let earlier = -1;
  block.forEach((child, offset) => {
    if (start + offset >= pos) return;
    if (child.type.name === "citation") earlier = text.length + 1;
    const piece = child.isText ? child.text! : "\uFFFC";
    for (let i = 0; i < piece.length && start + offset + i < pos; i++) {
      places.push(start + offset + i);
      text += piece[i];
    }
  });
  // The citation may follow the period: the sentence is then the one that just ended.
  const body = text.replace(/[\s\uFFFC]+$/, "").replace(/[.!?…]["”’)]?$/, "");
  let from = 0;
  for (const match of body.matchAll(/[.!?…]["”’)]?\s+(?=["“‘(]?[\p{Lu}\d])/gu))
    from = match.index + match[0].length;
  // In a sentence with several citations, each marks the words since the one before it.
  if (earlier > from && /[\p{L}\p{N}]{2}/u.test(body.slice(earlier))) {
    from = earlier + (/^[\s,;:.)\]–—-]+/.exec(body.slice(earlier))?.[0].length ?? 0);
  }
  return places[from] ?? pos;
}

function decorate(doc: ProseNode, marks: CitationMark[]): DecorationSet {
  if (!marks.length) return DecorationSet.empty;
  const decorations: Decoration[] = [];
  for (const citation of citationsOf(doc)) {
    const mark = marks.find(
      (one) => one.raw === citation.raw && one.nth === citation.nth,
    );
    if (!mark) continue;
    const name = `citation-flag citation-flag-${mark.tone}${mark.selected ? " citation-flag-selected" : ""}`;
    const from = sentenceStart(doc, citation.pos);
    if (from < citation.pos && !mark.alone)
      decorations.push(Decoration.inline(from, citation.pos, { class: name }));
    decorations.push(
      Decoration.node(citation.pos, citation.pos + citation.size, {
        class: `${name} citation-flag-end`,
      }),
    );
  }
  return DecorationSet.create(doc, decorations);
}

const EMPTY: MarksState = { marks: [], decorations: DecorationSet.empty };

/** Draws the citation check's marks, and keeps them in step with typing. */
export const CitationMarks = Extension.create({
  name: "citationMarks",

  addProseMirrorPlugins() {
    return [
      new Plugin<MarksState>({
        key: marksKey,
        state: {
          init: () => EMPTY,
          apply: (tr, state) => {
            const marks = tr.getMeta(marksKey) as CitationMark[] | undefined;
            if (marks)
              return marks.length
                ? { marks, decorations: decorate(tr.doc, marks) }
                : EMPTY;
            if (!tr.docChanged || !state.marks.length) return state;
            return { ...state, decorations: decorate(tr.doc, state.marks) };
          },
        },
        props: {
          decorations: (state) => marksKey.getState(state)?.decorations,
        },
      }),
    ];
  },
});

/** Shows these marks on the page; none takes them away. */
export function setCitationMarks(editor: Editor, marks: CitationMark[]): void {
  if (editor.isDestroyed) return;
  if (!marks.length && !marksKey.getState(editor.state)?.marks.length) return;
  editor.view.dispatch(
    editor.state.tr.setMeta(marksKey, marks).setMeta("addToHistory", false),
  );
}

/** Scrolls to a citation and selects it. False when the page has no such citation. */
export function showCitation(editor: Editor, raw: string, nth: number): boolean {
  if (editor.isDestroyed) return false;
  const found = citationsOf(editor.state.doc).find(
    (citation) => citation.raw === raw && citation.nth === nth,
  );
  if (!found) return false;
  editor.view.dispatch(
    editor.state.tr
      .setSelection(NodeSelection.create(editor.state.doc, found.pos))
      .setMeta("addToHistory", false),
  );
  const dom = editor.view.nodeDOM(found.pos);
  (dom instanceof Element ? dom : dom?.parentElement)?.scrollIntoView?.({
    block: "center",
  });
  return true;
}

/**
 * Puts other words in place of a citation's sentence, or of a quote in it:
 * the first place before the citation, in its block, where `from` stands as
 * plain text. False when the page doesn't have those words there any more.
 */
export function replaceBeforeCitation(
  editor: Editor,
  raw: string,
  nth: number,
  from: string,
  to: string,
): boolean {
  if (editor.isDestroyed || !from) return false;
  const doc = editor.state.doc;
  const found = citationsOf(doc).find(
    (citation) => citation.raw === raw && citation.nth === nth,
  );
  if (!found) return false;
  const $pos = doc.resolve(found.pos);
  const start = $pos.start();
  const end = $pos.end();
  let text = "";
  const places: number[] = [];
  $pos.parent.forEach((child, offset) => {
    const piece = child.isText ? child.text! : "\uFFFC";
    for (let i = 0; i < piece.length; i++) {
      places.push(start + offset + (child.isText ? i : 0));
      text += piece[i];
    }
  });
  // The last place the words stand before the citation; after it when they aren't before.
  const before = places.findIndex((place) => place >= found.pos);
  const place = (words: string) => {
    const last = text.lastIndexOf(words, before < 0 ? text.length : before);
    return last < 0 ? text.indexOf(words) : last;
  };
  let at = place(from);
  if (at < 0) {
    // A sentence's period stands after its citation: the words before it are what changes.
    const mark = /[.!?…]+$/.exec(from)?.[0];
    if (!mark) return false;
    from = from.slice(0, -mark.length).trimEnd();
    to = to.replace(/[.!?…]+$/, "").trimEnd();
    at = from ? place(from) : -1;
  }
  if (at < 0) return false;
  const first = places[at];
  const last = places[at + from.length - 1];
  if (first === undefined || last === undefined || last + 1 > end) return false;
  // Only text is replaced: a citation or a footnote in the middle stays the person's to move.
  if (text.slice(at, at + from.length).includes("\uFFFC")) return false;
  editor
    .chain()
    .command(({ tr }) => {
      tr.insertText(to, first, last + 1);
      return true;
    })
    .run();
  return true;
}
