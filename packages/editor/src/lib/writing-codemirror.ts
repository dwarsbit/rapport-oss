import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { StateEffect, StateField, type EditorState } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
} from "@codemirror/view";
import { editEntries, openContextMenu } from "@scholarkit/menu";
import type { WritingChecks } from "@scholarkit/writing";
import {
  CheckedBlock,
  WritingRunner,
  writingEntries,
  type PlacedIssue,
} from "./writing";

const setIssues = StateEffect.define<PlacedIssue[]>();

const decorate = (issues: PlacedIssue[]): DecorationSet =>
  Decoration.set(
    issues.map(({ from, to, issue }) =>
      Decoration.mark({
        class: `writing-${issue.kind}`,
        ...(issue.kind === "grammar" ? { attributes: { title: issue.message } } : {}),
        issue,
      }).range(from, to),
    ),
  );

const issuesField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects)
      if (effect.is(setIssues)) return decorate(effect.value);
    return value.map(tr.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

const BLOCK = /^(?:Paragraph|ATXHeading\d|SetextHeading\d|TableCell|Task)$/;
/** Markdown's own characters, left out of what is checked. */
const MARKS =
  /^(?:EmphasisMark|StrikethroughMark|HeaderMark|LinkMark|QuoteMark|TaskMarker|LinkTitle|LinkLabel|URL|HTMLTag|Comment)$/;
/** Math, citations, footnotes and links to pages, which Markdown reads as plain words. */
const NOT_WORDS = /\$[^$\n]+\$|\[\[[^\]\n]*\]\]|\[\^[^\]\n]*\]|\[[^\]\n]*@[^\]\n]*\]/g;

/** The file's paragraphs, headings and cells, without the Markdown around the words. */
export function markdownBlocks(state: EditorState): CheckedBlock[] {
  const tree = ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state);
  const blocks: CheckedBlock[] = [];
  tree.iterate({
    enter: (node) => {
      if (!BLOCK.test(node.name)) return true;
      const { from, to } = node;
      const source = state.sliceDoc(from, to);
      // A directive such as :::note.
      if (source.startsWith(":::")) return false;
      const holes: Array<{ from: number; to: number; stand: string }> = [];
      node.node.cursor().iterate((inner) => {
        if (MARKS.test(inner.name))
          holes.push({ from: inner.from, to: inner.to, stand: "" });
        else if (inner.name === "InlineCode")
          holes.push({ from: inner.from, to: inner.to, stand: "X" });
        else return true;
        return false;
      });
      for (const match of source.matchAll(NOT_WORDS)) {
        const start = from + match.index;
        const stand = match[0].startsWith("[^") ? "" : /@/.test(match[0]) ? "[1]" : "X";
        holes.push({ from: start, to: start + match[0].length, stand });
      }
      holes.sort((a, b) => a.from - b.from || b.to - a.to);
      const block = new CheckedBlock();
      let at = from;
      for (const hole of holes) {
        if (hole.from < at) continue;
        block.words(state.sliceDoc(at, hole.from), at);
        block.stand(hole.stand, hole.from);
        at = hole.to;
      }
      block.words(state.sliceDoc(at, to), at);
      if (block.text.trim()) blocks.push(block);
      return false;
    },
  });
  return blocks;
}

function issueAt(state: EditorState, pos: number): PlacedIssue | null {
  let found: PlacedIssue | null = null;
  state.field(issuesField).between(pos, pos, (from, to, value) => {
    const { issue } = value.spec as Pick<PlacedIssue, "issue">;
    found = { from, to, issue };
    return false;
  });
  return found;
}

/** Spelling and grammar in Markdown mode, as `Writing` has them in the blocks. */
export const writingInMarkdown = (checks: WritingChecks) => [
  issuesField,
  ViewPlugin.define((view) => {
    const runner = new WritingRunner(checks, {
      blocks: () => markdownBlocks(view.state),
      caret: () => {
        const { main } = view.state.selection;
        return main.empty ? main.head : null;
      },
      show: (issues) => view.dispatch({ effects: setIssues.of(issues) }),
    });
    return {
      update: (update) => {
        if (update.docChanged) runner.changed();
        else if (update.selectionSet) runner.moved();
      },
      destroy: () => runner.stop(),
    };
  }),
  EditorView.domEventHandlers({
    contextmenu: (event, view) => {
      const keyboard = event.clientX === 0 && event.clientY === 0;
      const pos = keyboard
        ? view.state.selection.main.head
        : view.posAtCoords({ x: event.clientX, y: event.clientY });
      const found = pos === null ? null : issueAt(view.state, pos);
      return openContextMenu(
        event,
        [
          ...writingEntries(checks, found?.issue ?? null, (insert) => {
            if (!found) return;
            view.dispatch({ changes: { from: found.from, to: found.to, insert } });
            view.focus();
          }),
          "separator",
          ...editEntries(event.target),
        ],
        { text: true },
      );
    },
  }),
];
