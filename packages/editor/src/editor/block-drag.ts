/*
 * The page while one of its blocks is dragged: the block leaves its place,
 * and a dashed slot shows where it lands. Only the drawing changes; the
 * page itself changes when the block is let go.
 */
import { Extension } from "@tiptap/core";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

/** A tall block takes a slot of this height, so the page around it stays in view. */
export const SLOT_HEIGHT = 160;

interface BlockDragState {
  /** Where the dragged block starts. */
  from: number;
  /** The places between the page's other blocks: before each one, and after the last. */
  gaps: number[];
  /** The gap it lands in; null leaves it where it is. */
  gap: number | null;
  /** The slot's height. */
  height: number;
}

const blockDragKey = new PluginKey<BlockDragState | null>("blockDrag");

/** The drag's meta goes past the undo history and doesn't count as an edit. */
const set = (view: EditorView, state: BlockDragState | null) =>
  view.dispatch(
    view.state.tr.setMeta(blockDragKey, state).setMeta("addToHistory", false),
  );

/** Another block of the page, measured from the page's top as the drag begins. */
export interface MeasuredBlock {
  pos: number;
  top: number;
  height: number;
}

/** The page's blocks without the dragged one, which gives up its height for its slot's. */
function measure(view: EditorView, from: number, spare: number): MeasuredBlock[] {
  const origin = view.dom.getBoundingClientRect().top;
  const blocks: MeasuredBlock[] = [];
  view.state.doc.forEach((_node, pos) => {
    const dom = view.nodeDOM(pos);
    if (pos === from || !(dom instanceof HTMLElement)) return;
    const { top, height } = dom.getBoundingClientRect();
    blocks.push({ pos, top: top - origin - (pos > from ? spare : 0), height });
  });
  return blocks;
}

/**
 * The gap a block lands in when let go at `y`; null when it's the one it is in.
 * `own` is that one. It reads the blocks as they stood before the drag: the
 * slot moves them under the pointer, and would make the answer jump.
 */
export function gapAt(blocks: MeasuredBlock[], y: number, own: number): number | null {
  const before = blocks.findIndex((block) => y < block.top + block.height / 2);
  const gap = before < 0 ? blocks.length : before;
  return gap === own ? null : gap;
}

/** Starts drawing a drag of the block at `from`; the drag then follows the pointer. */
export function startBlockDrag(view: EditorView, from: number, height: number) {
  const slot = Math.min(height, SLOT_HEIGHT);
  const blocks = measure(view, from, height - slot);
  const own = blocks.filter((block) => block.pos < from).length;
  const gaps = [...blocks.map((block) => block.pos), view.state.doc.content.size];
  set(view, { from, gaps, gap: null, height: slot });
  return {
    move(clientY: number) {
      const state = blockDragKey.getState(view.state);
      const gap = gapAt(blocks, clientY - view.dom.getBoundingClientRect().top, own);
      if (state && state.gap !== gap) set(view, { ...state, gap });
    },
    /** Ends the drawing. Gives where the block is now and where it lands, if it moves. */
    end(): { from: number; to: number } | null {
      const state = blockDragKey.getState(view.state);
      if (state) set(view, null);
      return state && state.gap !== null
        ? { from: state.from, to: state.gaps[state.gap] }
        : null;
    },
  };
}

function draw(doc: ProseNode, state: BlockDragState): DecorationSet {
  const { from, gaps, gap, height } = state;
  const node = doc.nodeAt(from);
  if (!node) return DecorationSet.empty;
  return DecorationSet.create(doc, [
    Decoration.node(from, from + node.nodeSize, { class: "block-away" }),
    Decoration.widget(
      gap === null ? from : gaps[gap],
      () => {
        const slot = document.createElement("div");
        slot.className = "block-slot";
        slot.style.height = `${height}px`;
        slot.contentEditable = "false";
        slot.setAttribute("aria-hidden", "true");
        return slot;
      },
      { side: -1, key: "block-slot", ignoreSelection: true },
    ),
  ]);
}

export const BlockDrag = Extension.create({
  name: "blockDrag",
  addProseMirrorPlugins() {
    return [
      new Plugin<BlockDragState | null>({
        key: blockDragKey,
        state: {
          init: () => null,
          apply: (tr, state) => {
            const meta = tr.getMeta(blockDragKey) as BlockDragState | null | undefined;
            if (meta !== undefined) return meta;
            if (!state || !tr.docChanged) return state;
            // Someone else changed the page: the block and the gaps move along.
            const from = tr.mapping.mapResult(state.from);
            if (from.deletedAfter) return null;
            const gaps = state.gaps.map((pos) => tr.mapping.map(pos));
            return { ...state, from: from.pos, gaps };
          },
        },
        props: {
          decorations: (state) => {
            const drag = blockDragKey.getState(state);
            return drag ? draw(state.doc, drag) : null;
          },
        },
      }),
    ];
  },
});
