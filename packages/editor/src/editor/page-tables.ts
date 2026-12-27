import type { Node } from "@tiptap/pm/model";
import {
  applyView,
  cellOf,
  cellText,
  fieldName,
  readDatabaseBlock,
  viewFields,
  type Entry,
  type Field,
  type View,
} from "../lib/database";
import type { DatabaseHost, PageTable } from "../lib/workspace";
import { t } from "@scholarkit/i18n";

/** A table of the page as rows of text; without a caption it has no name. */
export function tableRows(table: Node, name = ""): PageTable {
  const rows: string[][] = [];
  table.forEach((row) => {
    const cells: string[] = [];
    row.forEach((cell) => {
      cells.push(cell.textBetween(0, cell.content.size, " ", " ").trim());
    });
    rows.push(cells);
  });
  const header = table.firstChild?.firstChild?.type.name === "tableHeader";
  return { kind: "table", name, rows, header };
}

/** What a view of a database shows, with the names of its properties above it. */
export function databaseRows(
  name: string,
  entries: Entry[],
  view: View,
  fields: Field[],
): PageTable {
  const columns = viewFields(view, fields);
  return {
    kind: "database",
    // A chart follows the view it was made from.
    name: `${name}: ${view.name}`,
    header: true,
    rows: [
      [t("Title"), ...columns.map(fieldName)],
      ...applyView(entries, view, fields).map((entry) => [
        entry.title,
        ...columns.map((field) => cellText(cellOf(entry, field.key, field.kind))),
      ]),
    ],
  };
}

/** Every table and database in a page, in their order. */
export function pageTables(doc: Node, databases?: DatabaseHost): PageTable[] {
  const found: PageTable[] = [];
  doc.descendants((node, _pos, parent, index) => {
    if (node.type.name === "table") {
      // The caption stands under or above its table.
      const caption = [index + 1, index - 1]
        .map((at) => parent?.maybeChild(at))
        .find((one) => one?.type.name === "tableCaption");
      found.push(tableRows(node, caption?.textContent.trim()));
      return false;
    }
    if (node.type.name === "codeBlock" && node.attrs.language === "database") {
      const block = readDatabaseBlock(node.textContent);
      const path = block && databases?.find(block.source);
      const data = path ? databases?.read(path) : null;
      if (!data) return false;
      const { views, properties } = data.settings;
      const view = views.find((one) => one.name === block?.view) ?? views[0];
      if (view) found.push(databaseRows(data.title, data.entries, view, properties));
      return false;
    }
    return !node.isTextblock;
  });
  return found.filter(({ rows }) =>
    rows.slice(1).some((row) => row.some((cell) => cell.trim())),
  );
}
