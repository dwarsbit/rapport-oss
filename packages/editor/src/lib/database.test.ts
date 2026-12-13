import { describe, expect, it } from "vitest";
import {
  applyView,
  databaseOf,
  dateField,
  dayOf,
  groupEntries,
  groupField,
  monthDays,
  fromCsv,
  isDatabase,
  newDatabase,
  newEntry,
  parseCsv,
  readDatabase,
  readDatabaseBlock,
  readEntries,
  readValues,
  setEntryValue,
  summarize,
  summariesFor,
  valueFromAnswer,
  splitEntryProperties,
  joinEntryProperties,
  toCsv,
  viewFields,
  writeDatabase,
  writeDatabaseBlock,
  type DatabaseSettings,
  type Field,
} from "./database";
import { readPage, writePage } from "./page-file";

const settings: DatabaseSettings = {
  properties: [
    {
      key: "status",
      kind: "status",
      options: [
        { name: "To read", color: "sky" },
        { name: "Reading", color: "amber" },
        { name: "Read", color: "green" },
      ],
    },
    { key: "year", kind: "number" },
    { key: "themes", kind: "tags" },
    { key: "words", name: "Word count", kind: "words" },
  ],
  views: [
    {
      name: "Matrix",
      type: "table",
      columns: ["year", "status"],
      filter: [{ key: "year", op: "at-least", value: "2000" }],
      sort: [{ key: "year", descending: true }],
    },
  ],
};

const databasePage = writePage({
  title: "Reading list",
  properties: writeDatabase("tags: [thesis]", settings),
  markdown: "Every paper for chapter 2.\n",
});

const pages: Record<string, string> = {
  "Reading list.md": databasePage,
  "Reading list/Lee and See 2004.md": writePage({
    title: "Lee and See 2004",
    properties: "status: Read\nyear: 2004\nthemes: [trust, design]",
    markdown: "Trust guides reliance.\n",
  }),
  "Reading list/Parasuraman and Riley 1997.md": writePage({
    title: "Parasuraman and Riley 1997",
    properties: "status: Read\nyear: 1997",
    markdown: "",
  }),
  "Reading list/Hoff and Bashir 2015.md": writePage({
    title: "Hoff and Bashir 2015",
    properties: "status: Reading\nyear: 2015\nthemes: [trust, model]",
    markdown: "",
  }),
  "Reading list/Notes/Deeper.md": writePage({
    title: "Deeper",
    properties: "",
    markdown: "",
  }),
  "Introduction.md": writePage({ title: "Introduction", properties: "", markdown: "" }),
};

describe("database settings", () => {
  it("reads back what it writes, and keeps the other front matter lines", () => {
    const page = readPage(databasePage);
    expect(page.properties.startsWith("tags: [thesis]\ndatabase:")).toBe(true);
    expect(readDatabase(page.properties)).toEqual(settings);
  });

  it("replaces the block in place", () => {
    const first = writeDatabase("a: 1\nb: 2", newDatabase());
    const lines = first.split("\n");
    lines.push("c: 3");
    const next = writeDatabase(lines.join("\n"), settings);
    expect(next.startsWith("a: 1\nb: 2\ndatabase:")).toBe(true);
    expect(next.endsWith("\nc: 3")).toBe(true);
    expect(readDatabase(next)).toEqual(settings);
  });

  it("knows a database page from a page", () => {
    expect(isDatabase(databasePage)).toBe(true);
    expect(isDatabase(pages["Introduction.md"])).toBe(false);
    expect(readDatabase("title: x")).toBeNull();
    expect(databaseOf(pages, "Reading list/Lee and See 2004.md")).toBe(
      "Reading list.md",
    );
    expect(databaseOf(pages, "Introduction.md")).toBeNull();
  });

  it("is lenient with settings typed by hand", () => {
    const read = readDatabase(
      "database:\n  properties:\n    - key: status\n      kind: nonsense\n    - status\n    - key: title\n  views: nothing",
    );
    expect(read).toEqual({
      properties: [{ key: "status", kind: "text" }],
      views: [{ name: "Table", type: "table" }],
    });
  });
});

describe("entries", () => {
  const entries = readEntries(pages, "Reading list.md");

  it("are the pages directly in the database's folder", () => {
    expect(entries.map((entry) => entry.title)).toEqual([
      "Hoff and Bashir 2015",
      "Lee and See 2004",
      "Parasuraman and Riley 1997",
    ]);
    expect(entries[1].values).toEqual({
      status: "Read",
      year: 2004,
      themes: ["trust", "design"],
    });
    expect(entries[1].words).toBe(3);
  });

  it("are filtered and sorted by a view", () => {
    const view = settings.views[0];
    expect(applyView(entries, view, settings.properties).map((e) => e.title)).toEqual([
      "Hoff and Bashir 2015",
      "Lee and See 2004",
    ]);
    expect(viewFields(view, settings.properties).map((f) => f.key)).toEqual([
      "year",
      "status",
    ]);
  });

  it("sort a status in the order of its options, and search every value", () => {
    const view = { name: "", type: "table" as const, sort: [{ key: "status" }] };
    expect(
      applyView(entries, view, settings.properties).map((e) => e.values.status),
    ).toEqual(["Reading", "Read", "Read"]);
    expect(
      applyView(entries, view, settings.properties, "design").map((e) => e.title),
    ).toEqual(["Lee and See 2004"]);
    const tagged = {
      name: "",
      type: "table" as const,
      filter: [{ key: "themes", op: "is" as const, value: "model" }],
    };
    expect(applyView(entries, tagged, settings.properties).map((e) => e.title)).toEqual(
      ["Hoff and Bashir 2015"],
    );
  });

  it("change one line of their front matter", () => {
    const [status, year, themes, words] = settings.properties as [
      Field,
      Field,
      Field,
      Field,
    ];
    const source = pages["Reading list/Lee and See 2004.md"];
    const read = setEntryValue(source, status, "Reading");
    expect(readPage(read).properties).toBe(
      "status: Reading\nyear: 2004\nthemes: [trust, design]",
    );
    expect(readPage(setEntryValue(source, year, null)).properties).toBe(
      "status: Read\nthemes: [trust, design]",
    );
    expect(readPage(setEntryValue(source, themes, "a, b")).properties).toBe(
      "status: Read\nyear: 2004\nthemes: [a, b]",
    );
    expect(setEntryValue(source, words, 12)).toBe(source);
    expect(readPage(setEntryValue(source, year, "2004b")).properties).toBe(
      "status: Read\nyear: 2004b\nthemes: [trust, design]",
    );
  });

  it("keep the lines of their fields apart from the rest", () => {
    const properties = "status: Read\nnote: x\nthemes:\n  - a\n  - b\nyear: 2004";
    const { own, rest } = splitEntryProperties(properties, settings.properties);
    expect(own).toBe("status: Read\nthemes:\n  - a\n  - b\nyear: 2004");
    expect(rest).toBe("note: x");
    expect(readValues("status: Read\nyear: 2004\nthemes: [a, b]")).toEqual({
      status: "Read",
      year: 2004,
      themes: ["a", "b"],
    });
    expect(joinEntryProperties(own, "")).toBe(own);
    expect(joinEntryProperties("", rest)).toBe(rest);
  });

  it("start with a title and values", () => {
    const source = newEntry("New paper", settings.properties, { status: "To read" });
    expect(readPage(source)).toEqual({
      title: "New paper",
      properties: "status: To read",
      markdown: "",
    });
  });
});

describe("layouts", () => {
  const entries = readEntries(pages, "Reading list.md");
  const [status, , themes] = settings.properties as [Field, Field, Field];

  it("group a board by its status, in the order of the options", () => {
    const board = { name: "", type: "board" as const };
    expect(groupField(board, settings.properties)).toBe(status);
    const groups = groupEntries(entries, status);
    expect(groups.map((group) => [group.name, group.entries.length])).toEqual([
      ["To read", 0],
      ["Reading", 1],
      ["Read", 2],
      ["", 0],
    ]);
  });

  it("show an entry under each of its tags", () => {
    const list = { name: "", type: "list" as const, group: "themes" };
    expect(groupField(list, settings.properties)).toBe(themes);
    expect(groupField({ name: "", type: "list" }, settings.properties)).toBeNull();
    const groups = groupEntries(entries, themes);
    expect(groups.map((group) => [group.name, group.entries.length])).toEqual([
      ["trust", 2],
      ["model", 1],
      ["design", 1],
      ["", 1],
    ]);
  });

  it("put a calendar's days in weeks from Monday", () => {
    const days = monthDays(2026, 11);
    expect(days).toHaveLength(42);
    expect(days[0]).toBe("2026-11-30");
    expect(days[1]).toBe("2026-12-01");
    expect(dayOf("2026-12-03T10:00")).toBe("2026-12-03");
    expect(dayOf("soon")).toBeNull();
    expect(dateField({ name: "", type: "calendar" }, settings.properties)).toBeNull();
  });

  it("keep their settings", () => {
    const next: DatabaseSettings = {
      properties: [
        { key: "words", kind: "words", target: "goal" },
        { key: "goal", kind: "number" },
        { key: "due", kind: "date" },
      ],
      views: [
        { name: "Board", type: "board", group: "status" },
        { name: "Deadlines", type: "calendar", date: "due" },
      ],
    };
    expect(readDatabase(writeDatabase("", next))).toEqual(next);
  });

  it("find an entry's first picture and the start of its text", () => {
    const [entry] = readEntries(
      {
        "List.md": databasePage,
        "List/A.md": writePage({
          title: "A",
          properties: "",
          markdown: "Some **text** here.\n\n![Map](../attachments/map%201.png)\n",
        }),
      },
      "List.md",
    );
    expect(entry.image).toBe("attachments/map 1.png");
    expect(entry.excerpt).toBe("Some text here. Map");
  });
});

describe("CSV", () => {
  it("writes a view and reads it back", () => {
    const entries = readEntries(pages, "Reading list.md");
    const fields = settings.properties.slice(0, 3);
    const csv = toCsv(entries, fields);
    expect(csv.split("\r\n")[0]).toBe("Title,Status,Year,Themes");
    expect(csv).toContain('Lee and See 2004,Read,2004,"trust, design"');
    const read = fromCsv(csv, fields);
    expect(read.fields).toEqual(fields);
    expect(read.rows[1]).toEqual({
      title: "Lee and See 2004",
      values: { status: "Read", year: 2004, themes: ["trust", "design"] },
    });
  });

  it("makes fields of the kinds the values suggest", () => {
    const read = fromCsv(
      'Name;Method;N;Date;Notes\n"Smith; 2020";Survey;120;2024-01-05;"a ""quoted"" note"\nLee;Survey;80;2024-02-01;\nKim;Interviews;12;2024-03-01;x\n',
      [],
    );
    expect(read.fields.map((field) => [field.key, field.kind])).toEqual([
      ["method", "select"],
      ["n", "number"],
      ["date", "date"],
      ["notes", "text"],
    ]);
    expect(read.fields[1].name).toBeUndefined();
    expect(read.rows[0]).toEqual({
      title: "Smith; 2020",
      values: {
        method: "Survey",
        n: 120,
        date: "2024-01-05",
        notes: 'a "quoted" note',
      },
    });
  });

  it("reads quoted line breaks", () => {
    expect(parseCsv('a,b\r\n"one\ntwo",3\r\n')).toEqual([
      ["a", "b"],
      ["one\ntwo", "3"],
    ]);
  });
});

describe("the database block", () => {
  it("names a database and a view", () => {
    const text = writeDatabaseBlock({ source: "Reading list", view: "To read" });
    expect(text).toBe("source: Reading list\nview: To read");
    expect(readDatabaseBlock(text)).toEqual({
      source: "Reading list",
      view: "To read",
    });
    expect(readDatabaseBlock("view: x")).toBeNull();
    expect(readDatabaseBlock(": :")).toBeNull();
  });
});

describe("the summary row", () => {
  const entry = (title: string, values: Record<string, number | string | boolean>) => ({
    path: `T/${title}.md`,
    title,
    values,
    words: 10,
    excerpt: "",
  });
  const rows = [
    entry("a", { n: 4, done: true, day: "2027-02-01" }),
    entry("b", { n: 10, day: "2027-01-15" }),
    entry("c", { n: 1 }),
    entry("d", {}),
  ];
  const n: Field = { key: "n", kind: "number" };

  it("sums up numbers, counts and dates", () => {
    expect(summarize(rows, n, "sum")).toBe(15);
    expect(summarize(rows, n, "average")).toBe(5);
    expect(summarize(rows, n, "median")).toBe(4);
    expect(summarize(rows, n, "min")).toBe(1);
    expect(summarize(rows, n, "max")).toBe(10);
    expect(summarize(rows, n, "filled")).toBe(3);
    expect(summarize(rows, n, "empty")).toBe(1);
    expect(summarize(rows, { key: "done", kind: "checkbox" }, "checked")).toBe(1);
    expect(summarize(rows, { key: "day", kind: "date" }, "min")).toBe("2027-01-15");
    expect(summarize([], n, "average")).toBeNull();
    expect(summariesFor("checkbox")).toEqual(["checked"]);
  });

  it("keeps its settings with the view", () => {
    const next: DatabaseSettings = {
      ...settings,
      views: [{ name: "Table", type: "table", summary: { year: "average" } }],
    };
    expect(readDatabase(writeDatabase("", next))?.views[0].summary).toEqual({
      year: "average",
    });
    expect(
      readDatabase("database:\n  views:\n    - name: T\n      summary: { a: nonsense }")
        ?.views[0].summary,
    ).toBeUndefined();
  });
});

describe("values the assistant proposes", () => {
  it("are read for the property's kind", () => {
    const status: Field = {
      key: "status",
      kind: "status",
      options: [
        { name: "To read", color: "sky" },
        { name: "Read", color: "green" },
      ],
    };
    expect(valueFromAnswer({ key: "n", kind: "number" }, "N = 1,036")).toBe(1036);
    expect(valueFromAnswer({ key: "n", kind: "number" }, "12 000 people")).toBe(12000);
    expect(valueFromAnswer({ key: "n", kind: "number" }, "0.75")).toBe(0.75);
    expect(valueFromAnswer({ key: "s", kind: "text" }, '"23 clinicians."')).toBe(
      "23 clinicians",
    );
    expect(valueFromAnswer({ key: "s", kind: "text" }, "UNKNOWN")).toBeNull();
    expect(valueFromAnswer(status, "read")).toBe("Read");
    expect(valueFromAnswer(status, "Skimmed")).toBeNull();
    expect(valueFromAnswer({ key: "t", kind: "tags" }, "trust, design; trust")).toEqual(
      ["trust", "design"],
    );
    expect(valueFromAnswer({ key: "d", kind: "date" }, "On 2024-03-05.")).toBe(
      "2024-03-05",
    );
    expect(valueFromAnswer({ key: "c", kind: "checkbox" }, "Yes, it does")).toBe(true);
    expect(valueFromAnswer({ key: "l", kind: "link" }, "not a link")).toBeNull();
  });
});
