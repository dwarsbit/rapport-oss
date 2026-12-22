/*
 * Blocks wider than the text: an argument map, a table or a database
 * that doesn't fit the width of the text takes the full width of the
 * view (`block-wide` in editor.css). One that fits stays with the text.
 */
import { Extension } from "@tiptap/core";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  groupEntries,
  groupField,
  viewFields,
  type DatabaseSettings,
  type Field,
  type View,
} from "../lib/database";

/** A database table's columns: the title, and the button that adds a property. */
export const TITLE_WIDTH = 300;
export const ADD_WIDTH = 44;

/** How wide a database table draws a property. */
export function columnWidth(field: Field): number {
  switch (field.kind) {
    case "checkbox":
      return 96;
    case "number":
    case "words":
      return 110;
    case "tags":
      return 220;
    default:
      return 170;
  }
}

/** A board's lane with the gap after it, and a month of days: as `.db-lane` and `.db-calendar` draw them. */
const LANE = 272;
const MONTH = 7 * 120;

/**
 * How wide a database wants to be: as wide as its widest view, so going
 * from one view to another keeps the tabs where they are.
 */
export function databaseWidth({ properties, views }: DatabaseSettings): number {
  const width = (view: View): number => {
    switch (view.type) {
      case "table":
        return viewFields(view, properties).reduce(
          (sum, field) => sum + columnWidth(field),
          TITLE_WIDTH + ADD_WIDTH,
        );
      case "board": {
        const group = groupField(view, properties);
        return group ? groupEntries([], group).length * LANE : 0;
      }
      case "calendar":
        return MONTH;
      // Lists and galleries wrap to the width they get.
      default:
        return 0;
    }
  };
  return Math.max(0, ...views.map(width));
}

/** The width of a page's text on a screen with room for it: `.page` in editor.css, without its padding. */
export const TEXT_WIDTH = 568;

/** A character of a cell, and a cell's padding and border, in the table's type. */
const CHARACTER = 7;
const CELL = 21;
/** The widest a column asks to be: a longer text wraps. */
const COLUMN = 240;

/**
 * About how wide a table wants to be: each column as wide as its longest
 * cell, up to a width at which text reads well over several lines.
 */
export function tableWidth(table: ProseNode): number {
  const columns: number[] = [];
  table.forEach((row) => {
    let column = 0;
    row.forEach((cell) => {
      const span = Number(cell.attrs.colspan) || 1;
      let text = 0;
      let word = 0;
      cell.forEach((block) => {
        text = Math.max(text, block.textContent.length);
        for (const one of block.textContent.split(/\s+/))
          word = Math.max(word, one.length);
      });
      const width = Math.max(
        Math.min(text * CHARACTER + CELL, COLUMN),
        // A long word, such as a link, doesn't wrap.
        word * CHARACTER + CELL,
      );
      for (let i = 0; i < span; i++, column++)
        columns[column] = Math.max(columns[column] ?? 0, width / span);
    });
  });
  return columns.reduce((sum, width) => sum + width, 0);
}

/** Marks the tables of a page that don't fit the width of its text. */
export function wideTables(doc: ProseNode): DecorationSet {
  const decorations: Decoration[] = [];
  // Only the page's own blocks: a table in a callout or a toggle stays inside it.
  doc.forEach((node, pos) => {
    if (node.type.name === "table" && tableWidth(node) > TEXT_WIDTH)
      decorations.push(
        Decoration.node(pos, pos + node.nodeSize, { class: "block-wide" }),
      );
  });
  return DecorationSet.create(doc, decorations);
}

const wideKey = new PluginKey<DecorationSet>("wideTables");

/** Marks the tables that don't fit the width of the text. Maps and databases mark themselves. */
export const WideTables = Extension.create({
  name: "wideTables",

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: wideKey,
        state: {
          init: (_config, state) => wideTables(state.doc),
          apply: (tr, current) => (tr.docChanged ? wideTables(tr.doc) : current),
        },
        props: { decorations: (state) => wideKey.getState(state) },
      }),
    ];
  },
});

/**
 * Tells the page how wide the view around it is, which is what a wide
 * block grows to. Outside a page, such as in a slide or in the notes
 * next to a source, it does nothing: blocks stay within the text there.
 */
export function followViewWidth(doc: HTMLElement): () => void {
  const page = doc.closest<HTMLElement>(".page");
  const view = doc.closest<HTMLElement>("#page-scroll");
  if (!page || !view || typeof ResizeObserver === "undefined") return () => {};
  const set = () => page.style.setProperty("--view-width", `${view.clientWidth}px`);
  set();
  const observer = new ResizeObserver(set);
  observer.observe(view);
  return () => observer.disconnect();
}
