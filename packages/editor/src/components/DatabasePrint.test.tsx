import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DatabasePrint, PrintPagesProvider } from "./DatabasePrint";

const pages = {
  "Chapters.md": `---
title: Chapters
database:
  properties:
    - key: status
      kind: status
      options:
        - name: Draft
          color: amber
        - name: Done
          color: green
    - key: due
      kind: date
    - key: target
      name: Target words
      kind: number
  views:
    - name: Table
      type: table
      sort:
        - key: due
      summary:
        target: sum
    - name: Board
      type: board
      group: status
    - name: Deadlines
      type: calendar
      date: due
---
`,
  "Chapters/Introduction.md":
    "---\ntitle: Introduction\nstatus: Done\ndue: 2027-03-01\ntarget: 6000\n---\n",
  "Chapters/Methods.md": "---\ntitle: Methods\nstatus: Draft\ndue: 2027-02-01\n---\n",
};

const draw = (view?: string, source = "Chapters.md") =>
  renderToStaticMarkup(
    <PrintPagesProvider value={pages}>
      <DatabasePrint source={source} view={view} />
    </PrintPagesProvider>,
  );

describe("a database on paper", () => {
  it("draws a table in the view's order", () => {
    const html = draw();
    expect(html).toContain("<th><p>Target words</p></th>");
    expect(html.indexOf("Methods")).toBeLessThan(html.indexOf("Introduction"));
    expect(html).toContain("<p>6000</p>");
    expect(html).toMatch(/<tfoot>.*Sum 6000/);
  });

  it("draws a board as a table per column", () => {
    const html = draw("Board", "Chapters");
    expect(html.match(/<table/g)).toHaveLength(2);
    expect(html).not.toContain("<p>Status</p>");
  });

  it("draws a calendar as dates by month", () => {
    const html = draw("Deadlines");
    expect(html).not.toContain("<table");
    expect(html.match(/<li>/g)).toHaveLength(2);
  });

  it("draws nothing without the project's pages or the database", () => {
    expect(renderToStaticMarkup(<DatabasePrint source="Chapters.md" />)).toBe("");
    expect(draw(undefined, "Nothing")).toBe("");
  });
});
