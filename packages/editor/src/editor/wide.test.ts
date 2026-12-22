import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import type { DatabaseSettings } from "../lib/database";
import { documentExtensions } from "./extensions";
import { databaseWidth, TEXT_WIDTH, wideTables } from "./wide";

/** The page a Markdown text opens as. */
function page(markdown: string) {
  const editor = new Editor({
    element: null,
    extensions: documentExtensions(),
    content: markdown,
    contentType: "markdown",
  });
  const { doc } = editor.state;
  editor.destroy();
  return doc;
}

/** The page's blocks marked wide, by index. */
const wide = (markdown: string) => {
  const doc = page(markdown);
  return wideTables(doc)
    .find()
    .map(({ from }) => doc.resolve(from).index(0));
};

/** The page's first block and the first block in it. */
const blocks = (markdown: string) => {
  const first = page(markdown).firstChild;
  return [first?.type.name, first?.firstChild?.type.name];
};

const table = (columns: number, cell: string) =>
  [
    `|${" Head |".repeat(columns)}`,
    `|${" --- |".repeat(columns)}`,
    `|${` ${cell} |`.repeat(columns)}`,
  ].join("\n");
const sentence = "Mental states are dispositions to act in one way or another";

describe("tables wider than the text", () => {
  it("keeps a table that fits with the text", () => {
    expect(wide(table(4, "Smart"))).toEqual([]);
    // Two columns of prose wrap well at the width of the text.
    expect(wide(table(2, sentence))).toEqual([]);
  });

  it("widens a table with many columns, or long words", () => {
    expect(wide(`Before\n\n${table(4, sentence)}`)).toEqual([1]);
    expect(wide(table(9, "Smart, Place"))).toEqual([0]);
    expect(wide(table(1, "a".repeat(100)))).toEqual([0]);
  });

  it("leaves a table inside another block alone", () => {
    const quoted = table(4, sentence).replace(/^/gm, "> ");
    expect(blocks(quoted)).toEqual(["blockquote", "table"]);
    expect(wide(quoted)).toEqual([]);
  });
});

describe("databases wider than the text", () => {
  const settings = (over: Partial<DatabaseSettings>): DatabaseSettings => ({
    properties: [
      {
        key: "status",
        kind: "status",
        options: [
          { name: "To do", color: "gray" },
          { name: "Done", color: "green" },
        ],
      },
      { key: "due", kind: "date" },
    ],
    views: [],
    ...over,
  });

  it("takes the widest of its views", () => {
    const list = { name: "List", type: "list" } as const;
    const all = { name: "Table", type: "table" } as const;
    expect(databaseWidth(settings({ views: [list] }))).toBeLessThan(TEXT_WIDTH);
    expect(databaseWidth(settings({ views: [list, all] }))).toBeGreaterThan(TEXT_WIDTH);
    expect(
      databaseWidth(settings({ views: [{ ...all, columns: ["due"] }] })),
    ).toBeLessThan(TEXT_WIDTH);
    // To do, Done and the ones without a status.
    expect(
      databaseWidth(settings({ views: [{ name: "Board", type: "board" }] })),
    ).toBeGreaterThan(TEXT_WIDTH);
  });
});
