import { describe, expect, it } from "vitest";
import type { BinderWork } from "../references/binders";
import { pageReferences } from "../references/reference";
import { entriesFromWorks } from "./database-binder";
import type { Field } from "./database";

const work = (title: string, author: string, year: string): BinderWork => ({
  type: "article",
  author: [author],
  editor: [],
  title,
  year,
  container: "Human Factors",
  publisher: "",
  place: "",
  volume: "",
  issue: "",
  pages: "",
  doi: "",
  url: "",
  isbn: "",
  arxiv: "",
  pmid: "",
  binder: "b1",
  binderName: "Thesis",
  item: title,
  path: `${title}.pdf`,
  version: "1",
});

const fields: Field[] = [
  { key: "citation", kind: "citation" },
  { key: "year", kind: "number" },
  {
    key: "status",
    kind: "status",
    options: [
      { name: "To read", color: "sky" },
      { name: "Read", color: "green" },
    ],
  },
];

describe("entriesFromWorks", () => {
  it("makes one entry per work, with its key, year and reference", () => {
    const rows = entriesFromWorks(
      [
        work("Trust in automation", "Lee, John", "2004"),
        work("Trust and reliance", "Lee, John", "2004"),
      ],
      fields,
      ["lee2004"],
    );
    expect(rows.map((row) => row.title)).toEqual([
      "Trust in automation",
      "Trust and reliance",
    ]);
    const keys = rows.map((row) => row.values.citation);
    expect(keys[0]).not.toBe("lee2004");
    expect(new Set(keys).size).toBe(2);
    expect(rows[0].values.year).toBe(2004);
    expect(rows[0].values.status).toBe("To read");
    const [ref] = pageReferences(rows[0].markdown ?? "");
    expect(ref.key).toBe(keys[0]);
    expect(ref.binder?.item).toBe("Trust in automation");
  });

  it("leaves the year out where the database keeps none", () => {
    const [row] = entriesFromWorks(
      [work("Humans and automation", "Parasuraman, Raja", "1997")],
      [{ key: "citation", kind: "citation" }],
      [],
    );
    expect(row.values).toEqual({ citation: row.values.citation });
  });
});
