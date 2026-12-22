import { Extension } from "@tiptap/core";
import { editableOf, editEntries, openContextMenu } from "@scholarkit/menu";
import type { WritingChecks } from "@scholarkit/writing";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  CheckedBlock,
  WritingRunner,
  writingEntries,
  type PlacedIssue,
} from "../lib/writing";

const writingKey = new PluginKey<DecorationSet>("writing");

/** What an inline node reads as in a sentence. */
function standFor(node: ProseNode): string {
  switch (node.type.name) {
    case "hardBreak":
      return "\n";
    case "footnote":
      return "";
    case "citation":
      return "[1]";
    default:
      // An equation, a link to a page or an image: a word that is never wrong.
      return "X";
  }
}

/** The page's paragraphs, headings and cells. Code isn't checked. */
export function writingBlocks(doc: ProseNode): CheckedBlock[] {
  const blocks: CheckedBlock[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.spec.code) return false;
    const block = new CheckedBlock();
    node.forEach((child, offset) => {
      const at = pos + 1 + offset;
      const code = child.marks.some((mark) => mark.type.spec.code);
      if (child.isText && !code) block.words(child.text!, at);
      else block.stand(code ? "X" : standFor(child), at);
    });
    if (block.text.trim()) blocks.push(block);
    return false;
  });
  return blocks;
}

const decorate = (doc: ProseNode, issues: PlacedIssue[]) =>
  DecorationSet.create(
    doc,
    issues.map(({ from, to, issue }) =>
      Decoration.inline(
        from,
        to,
        {
          class: `writing-${issue.kind}`,
          ...(issue.kind === "grammar" ? { title: issue.message } : {}),
        },
        { issue },
      ),
    ),
  );

function issueAt(state: EditorState, pos: number): PlacedIssue | null {
  const [found] = writingKey.getState(state)?.find(pos, pos) ?? [];
  if (!found) return null;
  const { issue } = found.spec as Pick<PlacedIssue, "issue">;
  return { from: found.from, to: found.to, issue };
}

interface WritingOptions {
  /** The checks to use; none where the browser's own check is on, as on a phone. */
  checks(): WritingChecks | undefined;
  /** Calls back when they change. */
  subscribe(listener: () => void): () => void;
}

/** Hands an editor the app's checks, which change with the project and when you sign in. */
export function createWritingController(): {
  options: WritingOptions;
  set(checks: WritingChecks | undefined): void;
} {
  let current: WritingChecks | undefined;
  const listeners = new Set<() => void>();
  return {
    options: {
      checks: () => current,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    set: (checks) => {
      if (checks === current) return;
      current = checks;
      for (const listener of listeners) listener();
    },
  };
}

/**
 * Underlines misspelled words and grammar issues, and offers corrections in the right-click
 * menu.
 */
export const Writing = Extension.create<WritingOptions>({
  name: "writing",

  addOptions: () => createWritingController().options,

  addProseMirrorPlugins() {
    const { checks: current, subscribe } = this.options;
    return [
      new Plugin<DecorationSet>({
        key: writingKey,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, decorations) => {
            const issues = tr.getMeta(writingKey) as PlacedIssue[] | undefined;
            return issues
              ? decorate(tr.doc, issues)
              : decorations.map(tr.mapping, tr.doc);
          },
        },
        view: (view) => {
          let runner: WritingRunner | null = null;
          // A page you can only read isn't checked.
          const follow = () => {
            const checks = view.editable ? current() : undefined;
            if (runner?.checks === checks) return;
            runner?.stop();
            runner = checks
              ? new WritingRunner(checks, {
                  blocks: () => writingBlocks(view.state.doc),
                  caret: () =>
                    view.state.selection.empty ? view.state.selection.head : null,
                  show: (issues) =>
                    view.dispatch(
                      view.state.tr
                        .setMeta(writingKey, issues)
                        .setMeta("addToHistory", false),
                    ),
                })
              : null;
            if (!runner) view.dispatch(view.state.tr.setMeta(writingKey, []));
          };
          const unsubscribe = subscribe(follow);
          follow();
          return {
            update: (_view, before) => {
              follow();
              if (!before.doc.eq(view.state.doc)) runner?.changed();
              else if (!before.selection.eq(view.state.selection)) runner?.moved();
            },
            destroy: () => {
              unsubscribe();
              runner?.stop();
            },
          };
        },
        props: {
          decorations: (state) => writingKey.getState(state),
          handleDOMEvents: {
            contextmenu: (view, event) => {
              const checks = current();
              // A field inside a block, such as a quiz's answer, has the plain text menu.
              if (!checks || !view.editable || editableOf(event.target) !== view.dom)
                return false;
              const keyboard = event.clientX === 0 && event.clientY === 0;
              const pos = keyboard
                ? view.state.selection.head
                : view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
              const found = pos === undefined ? null : issueAt(view.state, pos);
              return openContextMenu(
                event,
                [
                  ...writingEntries(checks, found?.issue ?? null, (text) => {
                    if (!found) return;
                    view.dispatch(view.state.tr.insertText(text, found.from, found.to));
                    view.focus();
                  }),
                  "separator",
                  ...editEntries(event.target),
                ],
                { text: true },
              );
            },
          },
        },
      }),
    ];
  },
});
