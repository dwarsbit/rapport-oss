import { describe, expect, it } from "vitest";
import { BLOCKS, filterBlocks } from "./blocks";

const titles = (query: string) => filterBlocks(query).map((block) => block.title);

describe("filterBlocks", () => {
  it("lists every block for an empty query, but not what only typing shows", () => {
    const all = filterBlocks("");
    expect(all).toEqual(BLOCKS.filter((block) => !block.onlyTyped));
    expect(all.map(({ id }) => id)).toEqual(
      expect.arrayContaining(["automata", "logic"]),
    );
    expect(all.map(({ id }) => id)).not.toContain("truth-table");
  });

  it("finds what Automata and Logic make by its own name, and under the app's", () => {
    expect(titles("truth")[0]).toBe("Truth table");
    expect(titles("dfa")).toEqual(["Finite automaton"]);
    expect(titles("logic")).toEqual(["Logic", "Truth table", "Proof"]);
    expect(titles("automata")[0]).toBe("Automata");
  });

  it("knows the commands of Automata and Logic in every language", () => {
    const translated = BLOCKS.map((block) => ({ ...block, title: "Vertaald" }));
    const first = (query: string) => filterBlocks(query, translated)[0]?.id;
    expect(first("automata")).toBe("automata");
    expect(first("logic")).toBe("logic");
    expect(first("turing")).toBe("turing-machine");
    expect(first("grammar")).toBe("grammar");
    expect(first("truth")).toBe("truth-table");
    expect(first("proof")).toBe("proof");
  });

  it("puts titles that start with the query first", () => {
    expect(titles("t")).toEqual([
      "Text",
      "To-do list",
      "Toggle",
      "Table",
      "Table caption",
      "Turing machine",
      "Truth table",
      "Link to page",
      "Key terms",
      "Fill in the blanks",
      "Heading 1",
      "Callout",
      "Equation",
      "Learning goals",
      "Video",
      "Before and after",
      "Quiz",
      "Put in order",
      "Exercise",
      "Flashcards",
      "Assignment",
      "Grammar",
    ]);
  });

  it("matches keywords", () => {
    expect(titles("math")).toEqual(["Equation", "Symbol"]);
    expect(titles("todo")).toEqual(["To-do list"]);
  });

  it("matches a later word of the title", () => {
    expect(titles("list")).toEqual(["To-do list", "Bulleted list", "Numbered list"]);
  });

  it("ignores case and returns nothing for no match", () => {
    expect(titles("HEADING 2")).toEqual(["Heading 2"]);
    expect(titles("zzz")).toEqual([]);
  });

  it("gives every block a unique id", () => {
    expect(new Set(BLOCKS.map((block) => block.id)).size).toBe(BLOCKS.length);
  });
});
