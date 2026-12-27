import { describe, expect, it } from "vitest";
import { holdsBox, touches } from "../geometry";
import {
  EMPTY,
  hasGrid,
  holdsItems,
  isArrow,
  isShape,
  onShape,
  textOf,
  type Drawing,
  type Shape,
} from "../model";
import { sceneOf } from "../scene";
import { changedBy, placedBeside, readChange } from "./change";
import { checked } from "./check";
import { drawn } from "./draft";
import { readDraft } from "./read";
import { described, lanesOf, partOf, SheetNames } from "./sheet";
import { TRIALS } from "./trials";

const shapesIn = ({ items }: Drawing) => items.filter(isShape);
const called = (drawing: Drawing, text: string): Shape =>
  shapesIn(drawing).find((one) => textOf(one.text).replaceAll("\u00a0", " ") === text)!;
/** Pairs of shapes that lie on each other, apart from frames and lanes with what is in them. */
const onEachOther = (drawing: Drawing) => {
  const all = shapesIn(drawing);
  return all.flatMap((a, i) =>
    all
      .slice(i + 1)
      .filter(
        (b) =>
          touches(a, b) &&
          !(holdsItems(a) && holdsBox(a, b)) &&
          !(holdsItems(b) && holdsBox(b, a)),
      )
      .map((b) => `${textOf(a.text)} / ${textOf(b.text)}`),
  );
};

/** A sheet with a drawn trial, and the names the model knows its shapes by. */
function sheetOf(name: string) {
  const { text, draft } = TRIALS[name]!;
  const names = new SheetNames();
  const { drawing, ids } = drawn(draft, text);
  ids.forEach((id, own) => names.give(id, own));
  const change = (value: unknown, on = drawing, said = text) =>
    changedBy(on, readChange(value, on, names), names, said);
  return { text, drawing, names, change };
}

describe("a draft from text", () => {
  it.each(Object.entries(TRIALS))("draws the %s trial", (_name, { text, draft }) => {
    const { drawing, checks, ids } = drawn(readDraft(draft), text);
    expect(ids.size).toBe(draft.shapes.length);
    expect(drawing.items.filter(isArrow)).toHaveLength(draft.arrows.length);
    expect(sceneOf(drawing).box.width).toBeGreaterThan(0);
    expect(onEachOther(drawing)).toEqual([]);
    // Every quote and number of these answers is in the text they were written from.
    for (const { from, unknown } of checks.values()) {
      expect(from).toBeTruthy();
      expect(unknown).toEqual([]);
    }
  });

  it("keeps the shapes of a phase together, whatever order they come in", () => {
    const draft = readDraft({
      parts: "frames",
      shapes: [
        { id: "a", is: "step", text: "Read", in: "First" },
        { id: "b", is: "step", text: "Ask", in: "Second" },
        { id: "c", is: "step", text: "Write", in: "First" },
        { id: "d", is: "side", text: "Left out" },
      ],
      arrows: [
        { from: "a", to: "c" },
        { from: "c", to: "b" },
        { from: "a", to: "d" },
      ],
    });
    const { drawing } = drawn(draft, "");
    expect(onEachOther(drawing)).toEqual([]);
    const part = (text: string) => partOf(drawing, called(drawing, text))?.name;
    expect(["Read", "Write", "Left out", "Ask"].map(part)).toEqual([
      "First",
      "First",
      "First",
      "Second",
    ]);
  });

  it("draws a model in which one shape changes two arrows and has one itself", () => {
    const draft = readDraft({
      model: true,
      shapes: ["x", "y", "z", "w", "v"].map((id) => ({ id, is: "idea", text: id })),
      arrows: [
        { from: "x", to: "y" },
        { from: "z", to: "y" },
        { from: "w", to: "x>y" },
        { from: "w", to: "z>y" },
        { from: "w", to: "y" },
        { from: "v", to: "x -> y" },
      ],
    });
    const { drawing } = drawn(draft, "");
    expect(shapesIn(drawing)).toHaveLength(5);
    expect(onEachOther(drawing)).toEqual([]);
  });

  it("survives a loop in a model, and a draft without arrows", () => {
    const shapes = ["a", "b"].map((id) => ({ id, is: "idea", text: id }));
    const loop = [
      { from: "a", to: "b" },
      { from: "b", to: "a" },
    ];
    expect(
      drawn(readDraft({ model: true, shapes, arrows: loop }), "").drawing.items,
    ).toHaveLength(4);
    expect(onEachOther(drawn(readDraft({ shapes }), "").drawing)).toEqual([]);
  });
});

describe("reading a draft", () => {
  const shapes = [
    { id: "a", is: "start", text: "Start" },
    { id: 2, is: "banana", text: " Two \r\n\n lines " },
  ];
  it("puts small slips right", () => {
    expect(
      readDraft({
        way: "sideways",
        shapes,
        arrows: [
          { from: "a", to: 2 },
          { from: "a", to: "2" },
          { from: "a", to: "a" },
        ],
      }),
    ).toEqual({
      way: "down",
      shapes: [
        { id: "a", is: "start", text: "Start" },
        { id: "2", is: "step", text: "Two\nlines" },
      ],
      arrows: [{ from: "a", to: "2" }],
    });
  });
  it.each([
    ["no shapes", { shapes: [] }, "no shapes"],
    ["a shape without words", { shapes: [{ id: "a", text: " " }] }, "has no text"],
    ["an id twice", { shapes: [shapes[0], shapes[0]] }, "Two shapes"],
    [
      "an arrow to nothing",
      { shapes, arrows: [{ from: "a", to: "q" }] },
      'no shape "q"',
    ],
    [
      "an effect on no arrow",
      { model: true, shapes, arrows: [{ from: "a", to: "2>a" }] },
      "no arrow 2 -> a",
    ],
    ["a list that is none", { shapes: "a" }, "list of objects"],
    [
      "too many shapes",
      { shapes: Array.from({ length: 81 }, (_, i) => ({ id: i, text: "x" })) },
      "At most 80",
    ],
  ])("says what is wrong with %s", (_name, value, message) => {
    expect(() => readDraft(value)).toThrow(message);
  });
});

describe("the check against the text", () => {
  const text =
    "We asked 2,000 people (T1) and kept those above 0.80; ten “dropped out”.";
  const unknown = (words: string) => checked({ text: words }, text).unknown;
  it("finds numbers that aren't in the text", () => {
    expect(unknown("Asked (n = 2000)")).toEqual([]);
    expect(unknown("Above 0.80 at T3")).toEqual([]);
    expect(unknown("Kept 1,990 of 2,000, 1,990 in all")).toEqual(["1,990"]);
    expect(unknown("Above 0.8")).toEqual(["0.8"]);
  });
  it("looks a quote up, however its quotes and spaces are written", () => {
    const from = (words: string) => checked({ text: "x", from: words }, text).from;
    expect(from('ten "dropped  out"')).toBeTruthy();
    expect(from("We asked 2,000 people … above 0.80.")).toBeTruthy();
    expect(from("Ten people left")).toBeNull();
    expect(from("…")).toBeNull();
  });
});

describe("a change to the sheet", () => {
  it("names what is on the sheet, and keeps the names", () => {
    const { drawing, names } = sheetOf("trial");
    const [first] = shapesIn(drawing);
    const text = described(drawing, names, new Set([first!.id]));
    expect(text).toContain(
      '- a [start] "Assessed for eligibility (n = 412)" (selected)',
    );
    expect(text).toContain('- x [side] "Excluded (n = 92) / Inclusion criteria');
    expect(text).toContain("- r1: a -> x");
    expect(described(drawing, names)).toBe(text.replace(" (selected)", ""));
    expect(described(EMPTY, names)).toBe("The sheet is empty.");
  });

  it("adds a step between two others", () => {
    const { change } = sheetOf("trial");
    const { drawing, checks, ids } = change({
      add: [{ id: "base", is: "step", text: "Baseline sleep diary (n = 320)" }],
      arrows: [
        { from: "a", to: "base" },
        { from: "base", to: "r" },
      ],
      remove: ["a>r"],
    });
    expect(onEachOther(drawing)).toEqual([]);
    const [above, own, below] = [
      "Assessed for eligibility (n = 412)",
      "Baseline sleep diary (n = 320)",
      "Randomly assigned (n = 320)",
    ].map((text) => called(drawing, text).y);
    expect(above).toBeLessThan(own!);
    expect(own).toBeLessThan(below!);
    expect(checks.get(ids.get("base")!)).toEqual({ from: null, unknown: [] });
  });

  it("puts what was left out beside its step", () => {
    const { change } = sheetOf("trial");
    const { drawing } = change({
      add: [{ id: "m", is: "side", text: "Moved away (n = 3)" }],
      arrows: [{ from: "cd", to: "m" }],
    });
    const [host, side] = [
      drawing.items.filter(isArrow).find(({ to }) => {
        return onShape(to) && to.shape === called(drawing, "Moved away (n = 3)").id;
      })!,
      called(drawing, "Moved away (n = 3)"),
    ];
    const from = shapesIn(drawing).find(
      ({ id }) => onShape(host.from) && id === host.from.shape,
    )!;
    expect(side.y + side.height / 2).toBeCloseTo(from.y + from.height / 2, 0);
    expect(onEachOther(drawing)).toEqual([]);
  });

  it("changes words and looks, and leaves the rest where it is", () => {
    const { drawing: before, change } = sheetOf("interviews");
    const { drawing, checks } = change({
      set: [
        { id: "k", text: "Eight participants comment (n = 8)", is: "document" },
        { id: "h>j", text: "Yes, 0.80" },
      ],
    });
    const next = called(drawing, "Eight participants comment (n = 8)");
    expect(next.kind).toBe("document");
    expect(checks.get(next.id)!.unknown).toEqual(["8"]);
    const moved = shapesIn(before).filter((one) => {
      const now = shapesIn(drawing).find(({ id }) => id === one.id)!;
      return one.id !== next.id && (now.x !== one.x || now.y !== one.y);
    });
    expect(moved).toEqual([]);
  });

  it("adds a step to a lane, moves one to another and makes a new lane", () => {
    const { change } = sheetOf("lanes");
    const { drawing } = change({
      add: [
        { id: "n", is: "step", in: "Courier", text: "Sign for the box" },
        { id: "o", is: "end", in: "Biobank", text: "Keep the samples" },
        { id: "p", is: "step", text: "Weigh" },
      ],
      arrows: [
        { from: "c", to: "n" },
        { from: "g", to: "o" },
        { from: "f", to: "p" },
      ],
      set: [{ id: "b", in: "Lab technician" }],
    });
    const lanes = drawing.items.find((item) => item.kind === "lanes")!;
    expect(isShape(lanes) && hasGrid(lanes) && lanesOf(lanes)).toContain("Biobank");
    const part = (text: string) => partOf(drawing, called(drawing, text))?.name;
    expect(part("Sign for the box")).toBe("Courier");
    expect(part("Keep the samples")).toBe("Biobank");
    expect(part("Weigh")).toBe("Lab technician");
    expect(part("Label with study number")).toBe("Lab technician");
    expect(part("Bring to the lab within four hours")).toBe("Courier");
    expect(onEachOther(drawing)).toEqual([]);
  });

  it("adds a step to a frame, which grows without taking in what is beside it", () => {
    const { change } = sheetOf("phases");
    const { drawing } = change({
      add: [{ id: "n", is: "step", in: "Phase 1", text: "Read theses" }],
      arrows: [{ from: "b", to: "n" }],
    });
    const part = (text: string) => partOf(drawing, called(drawing, text))?.name;
    expect(part("Read theses")).toBe("Phase 1");
    expect(part("Build a questionnaire")).toBe("Phase 2");
    expect(part("Send to 2,000 households")).toBe("Phase 3");
    expect(onEachOther(drawing)).toEqual([]);
  });

  it("removes a shape with its arrows, and leaves places alone when asked", () => {
    const { drawing: before, change } = sheetOf("trial");
    const { drawing } = change({ remove: ["x"], layout: "keep" });
    expect(before.items.length - drawing.items.length).toBe(2);
    for (const one of drawing.items)
      expect(before.items.find(({ id }) => id === one.id)).toEqual(one);
  });

  it("turns a chart to the side", () => {
    const { change } = sheetOf("trial");
    expect(change({ way: "right", set: [{ id: "a", text: "Assessed" }] }).way).toBe(
      "right",
    );
  });

  it.each([
    [{ add: [{ id: "a", text: "x" }] }, 'has a shape "a" already'],
    [{ set: [{ id: "q", text: "x" }] }, 'There is no "q"'],
    [{ remove: ["q"] }, 'There is no "q"'],
    [{ arrows: [{ from: "a", to: "q" }] }, 'no shape "q"'],
    [{}, "nothing in it"],
  ])("says what is wrong with %j", (value, message) => {
    const { change } = sheetOf("trial");
    expect(() => change(value)).toThrow(message);
  });

  it("puts a second diagram beside the first", () => {
    const [one, two] = [sheetOf("trial").drawing, sheetOf("model").drawing];
    const both = placedBeside(one, two);
    expect(both.items).toHaveLength(one.items.length + two.items.length);
    expect(onEachOther(both)).toEqual([]);
  });
});
