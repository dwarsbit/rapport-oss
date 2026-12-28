// Questions a student answers with work an engine can check: an automaton, an expression, a truth
// table, a proof, a counterexample, a sentence in symbols, a chart that they read or make, a
// worked solution, a diagram to draw, the test that answers a question about a table, or a
// molecule or mechanism that they draw. A teacher's quiz, Practice's quiz master and the drills
// all ask them. The answer to one is checked by code (apps/api/src/checking), with the engines of
// Automata, Logic, Chart, Formula and Molecule, never by the model. What comes back is evidence: a
// word the automaton gets wrong, a line that doesn't follow, an arrow that points the wrong way.

import { z } from "zod";
import { itemId, words } from "./primer-text.js";
import {
  askedDiagramFields,
  diagramAnswer,
  diagramEvidence,
  diagramFields,
  diagramKey,
} from "./worked-diagrams.js";
import {
  SOLUTION_MOST,
  askedSolutionFields,
  solutionAnswer,
  solutionEvidence,
  solutionFields,
  solutionKey,
} from "./worked-solutions.js";

export const workedKinds = [
  "automaton",
  "language",
  "table",
  "proof",
  "counterexample",
  "symbols",
  "reading",
  "chart",
  "test",
  "solution",
  "diagram",
  "molecule",
  "stereo",
  "mechanism",
] as const;
export const workedKind = z.enum(workedKinds);
export type WorkedKind = z.infer<typeof workedKind>;

export const isWorked = <T extends { kind: string }>(
  one: T,
): one is Extract<T, { kind: WorkedKind }> =>
  (workedKinds as readonly string[]).includes(one.kind);

/** The most of each thing that can be sent, so that checking it stays quick. */
export const WORKED_MOST = {
  states: 40,
  transitions: 400,
  expression: 300,
  grammar: 1500,
  words: 8,
  word: 60,
  formula: 200,
  premises: 6,
  /** Letters in a truth table: 16 rows. */
  letters: 4,
  columns: 24,
  lines: 60,
  things: 5,
  versions: 40,
  version: 60,
  /** The table behind a chart. */
  tableColumns: 8,
  tableRows: 300,
  cell: 60,
  /** A drawing in Molecule. */
  atoms: 120,
  bonds: 140,
  arrows: 6,
  notes: 12,
  curves: 12,
} as const;

// ---------- Automata and languages ----------

const stateId = z.string().regex(/^[A-Za-z0-9_-]{1,24}$/);
const coordinate = z.number().finite().min(-20_000).max(20_000);

/** A finite automaton as it is drawn. */
export const drawnAutomaton = z.object({
  states: z
    .array(
      z.object({
        id: stateId,
        name: words(12),
        x: coordinate,
        y: coordinate,
        accept: z.boolean().default(false),
      }),
    )
    .max(WORKED_MOST.states),
  start: stateId.nullable(),
  transitions: z
    .array(
      z.object({
        from: stateId,
        to: stateId,
        /** One character, or empty for a step without reading. */
        read: words(2).refine((read) => [...read].length < 2),
      }),
    )
    .max(WORKED_MOST.transitions),
  /** Arrows someone moved, by "from>to". */
  bends: z.record(z.string().max(50), coordinate).optional(),
});
export type DrawnAutomaton = z.infer<typeof drawnAutomaton>;

/** The words a question is about, as an expression, a grammar or a drawn automaton. */
export const wordsOf = z.discriminatedUnion("as", [
  z.object({
    as: z.literal("expression"),
    text: words(WORKED_MOST.expression).default(""),
  }),
  z.object({ as: z.literal("grammar"), text: words(WORKED_MOST.grammar).default("") }),
  z.object({ as: z.literal("automaton"), automaton: drawnAutomaton }),
]);
export type WordsOf = z.infer<typeof wordsOf>;

/** What a student is given of the words: nothing, as text, or as a drawing. */
export const wordsShown = z.enum(["no", "text", "drawing"]);
export type WordsShown = z.infer<typeof wordsShown>;

export const languageForm = z.enum(["expression", "grammar", "word"]);
export type LanguageForm = z.infer<typeof languageForm>;

const someWords = z.array(words(WORKED_MOST.word)).max(WORKED_MOST.words).default([]);

const languageFields = {
  language: wordsOf.default({ as: "expression", text: "" }),
  shown: wordsShown.default("no"),
  /** Words the teacher or the model says are in the language, or not: they test the answer. */
  accepts: someWords,
  rejects: someWords,
  /**
   * An earlier part of the same problem whose words this one is about. A mistake there doesn't
   * count twice: an answer that is right for the student's own earlier part is right.
   */
  follows: itemId.nullable().default(null),
};

// ---------- Logic ----------

const formula = words(WORKED_MOST.formula);
const premises = z.array(formula).max(WORKED_MOST.premises).default([]);

export const tableMode = z.enum(["formula", "argument", "compare"]);
export type TableMode = z.infer<typeof tableMode>;

/** What a truth table shows. */
export const tableSays = z.enum([
  "always",
  "never",
  "sometimes",
  "valid",
  "invalid",
  "same",
  "different",
]);
export type TableSays = z.infer<typeof tableSays>;

export const tableSaysOf: Record<TableMode, TableSays[]> = {
  formula: ["always", "sometimes", "never"],
  argument: ["valid", "invalid"],
  compare: ["same", "different"],
};

/** A small world: its things are 0, 1, 2 and so on. A row of a truth table is one of size 1. */
export const smallWorld = z.object({
  size: z.number().int().min(1).max(WORKED_MOST.things),
  names: z.record(z.string().max(8), z.number().int().min(0)),
  /** What each predicate is true of, by name and places, such as "L/2"; "P/0" is a sentence. */
  holds: z.record(
    z.string().max(12),
    z.array(z.array(z.number().int().min(0)).max(4)).max(700),
  ),
});
export type SmallWorld = z.infer<typeof smallWorld>;

export const proofLine = z.object({
  depth: z.number().int().min(0).max(12),
  text: formula,
  /** A rule's id or name, or "AS" for an assumption. */
  rule: words(20),
  cites: words(60),
});
export type ProofLine = z.infer<typeof proofLine>;

const letters = z
  .array(z.object({ letter: words(12), means: words(200) }))
  .max(12)
  .default([]);

// ---------- Charts ----------

/** A table of data, by column. */
export const chartTable = z
  .array(
    z.object({
      name: words(WORKED_MOST.cell),
      type: z.enum(["number", "text", "date"]),
      cells: z.array(words(WORKED_MOST.cell)).max(WORKED_MOST.tableRows),
    }),
  )
  .max(WORKED_MOST.tableColumns);
export type ChartTable = z.infer<typeof chartTable>;

const columnAt = z
  .number()
  .int()
  .min(0)
  .max(WORKED_MOST.tableColumns - 1)
  .nullable()
  .default(null);

export const chartKind = z.enum(["bars", "box", "histogram", "scatter", "line"]);
export type ChartKind = z.infer<typeof chartKind>;

/** What a chart shows of its table. Columns are named by their place. */
export const chartLook = z.object({
  kind: chartKind.default("bars"),
  x: columnAt,
  y: columnAt,
  color: columnAt,
  bars: z.enum(["beside", "stacked", "shares"]).default("beside"),
  middle: z.enum(["mean", "median", "total"]).default("mean"),
  error: z.enum(["none", "sd", "se", "ci"]).default("none"),
  trend: z.enum(["none", "one", "each"]).default("none"),
  points: z.boolean().default(false),
  sideways: z.boolean().default(false),
});
export type ChartLook = z.infer<typeof chartLook>;

/** What a student reads from a chart: one number, or the name of the group with the most. */
export const readingAsk = z.enum(["value", "most", "least"]);
export type ReadingAsk = z.infer<typeof readingAsk>;
/** The height of a bar or a point, or a part of a box. The spread is that of the middle half. */
export const readingWhat = z.enum(["value", "median", "q1", "q3", "spread"]);
export type ReadingWhat = z.infer<typeof readingWhat>;

/**
 * What a test asks of a table: whether a number differs between groups or between two moments, or
 * whether two numbers or two columns with names go together.
 */
export const testSort = z.enum(["groups", "moments", "numbers", "categories"]);
export type TestSort = z.infer<typeof testSort>;

/** A test, set up for a table. Columns are named by their place. */
export const testLook = z.object({
  sort: testSort.default("groups"),
  /** The number to compare, the first moment, or one of two. */
  first: columnAt,
  /** The groups, the second moment, or the other one. */
  second: columnAt,
  /** Whether the same people or things were measured each time. Two that go together have no say in it. */
  same: z.boolean().default(false),
  /** By the order of the values, for which one extreme value matters less. */
  ranks: z.boolean().default(false),
});
export type TestLook = z.infer<typeof testLook>;

const chartFields = {
  columns: chartTable.default([]),
  look: chartLook.default(chartLook.parse({})),
};

// ---------- Molecules ----------

const drawnId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const place = z.number().finite().min(-10_000).max(10_000);
const point = z.object({ x: place, y: place });
const electrons = z.union([z.object({ atom: drawnId }), z.object({ bond: drawnId })]);

/** A pair of electrons that moves. */
export const drawnCurve = z.object({
  id: drawnId,
  from: electrons,
  to: electrons,
  bend: z.number().finite().min(-6).max(6),
});
export type DrawnCurve = z.infer<typeof drawnCurve>;

/** Molecules and arrows as they are drawn, without how they look. One bond is one long. */
export const drawnMolecule = z.object({
  atoms: z
    .array(
      point.extend({
        id: drawnId,
        el: words(10),
        charge: z.number().int().min(-4).max(4).default(0),
        pairs: z.boolean().optional(),
      }),
    )
    .max(WORKED_MOST.atoms)
    .default([]),
  bonds: z
    .array(
      z.object({
        id: drawnId,
        a: drawnId,
        b: drawnId,
        order: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        wedge: z.enum(["up", "down"]).optional(),
      }),
    )
    .max(WORKED_MOST.bonds)
    .default([]),
  arrows: z
    .array(
      z.object({
        id: drawnId,
        from: point,
        to: point,
        kind: z.enum(["one", "both", "resonance"]).default("one"),
        above: words(200).default(""),
        below: words(200).default(""),
      }),
    )
    .max(WORKED_MOST.arrows)
    .default([]),
  notes: z
    .array(point.extend({ id: drawnId, text: words(200) }))
    .max(WORKED_MOST.notes)
    .default([]),
  curves: z.array(drawnCurve).max(WORKED_MOST.curves).default([]),
});
export type DrawnMolecule = z.infer<typeof drawnMolecule>;
const nothingDrawn = drawnMolecule.parse({});

/** Which way round a stereocenter is. */
export const handed = z.enum(["R", "S"]);
const centers = z
  .array(z.object({ atom: drawnId, side: handed.nullable().default(null) }))
  .max(WORKED_MOST.atoms);

// ---------- What is asked ----------

/** Words in the question and its answer that change from one student to the next. */
export const questionVersions = z.object({
  // A worked solution changes its whole formula.
  from: words(SOLUTION_MOST.latex).default(""),
  to: z.array(words(SOLUTION_MOST.latex)).max(WORKED_MOST.versions).default([]),
});
export type QuestionVersions = z.infer<typeof questionVersions>;

/** What someone writes to ask one, next to what every question has. */
export const workedFields = {
  automaton: {
    kind: z.literal("automaton"),
    ...languageFields,
    /** One way to go for each symbol, and no steps without reading. */
    deterministic: z.boolean().default(false),
    /** With as few states as a deterministic one can have. */
    fewest: z.boolean().default(false),
  },
  language: {
    kind: z.literal("language"),
    ...languageFields,
    form: languageForm.default("expression"),
    /** For a word: how long it is at least. */
    least: z.number().int().min(0).max(20).default(0),
  },
  table: {
    kind: z.literal("table"),
    mode: tableMode.default("formula"),
    /** For two formulas to compare: the first one. */
    premises,
    conclusion: formula.default(""),
    /** A column for every part of a formula too. */
    between: z.boolean().default(true),
  },
  proof: {
    kind: z.literal("proof"),
    premises,
    conclusion: formula.default(""),
    /** Rules that can't be used, by id. */
    off: z.array(z.string().max(12)).max(30).default([]),
  },
  counterexample: {
    kind: z.literal("counterexample"),
    premises,
    conclusion: formula.default(""),
  },
  symbols: {
    kind: z.literal("symbols"),
    /** What the letters stand for: the student gets these. */
    letters,
    formula: formula.default(""),
  },
  reading: {
    kind: z.literal("reading"),
    ...chartFields,
    ask: readingAsk.default("value"),
    what: readingWhat.default("value"),
    /** For a value: the group, as the chart calls it, such as "Adelie" or "Adelie, Male". */
    of: words(140).default(""),
  },
  chart: {
    kind: z.literal("chart"),
    ...chartFields,
    /** Whether the student is told in words what to show: a drill has no text of its own. */
    told: z.boolean().default(false),
  },
  test: {
    kind: z.literal("test"),
    columns: chartTable.default([]),
    look: testLook.default(testLook.parse({})),
    /** As with a chart: for a drill. */
    told: z.boolean().default(false),
  },
  solution: solutionFields,
  diagram: diagramFields,
  molecule: {
    kind: z.literal("molecule"),
    /** What the student sees beside the question, such as what reacts. Empty for nothing. */
    given: drawnMolecule.default(nothingDrawn),
    drawing: drawnMolecule.default(nothingDrawn),
    /** Whether R and S, and E and Z, have to be right too. */
    sides: z.boolean().default(true),
    /** Whether the student is told in words what to draw: a drill has no text of its own. */
    told: z.boolean().default(false),
  },
  stereo: {
    kind: z.literal("stereo"),
    drawing: drawnMolecule.default(nothingDrawn),
    /** Whether they say R or S of each, instead of finding them. */
    letters: z.boolean().default(false),
  },
  mechanism: {
    kind: z.literal("mechanism"),
    /** What reacts, the arrow and what it becomes, with curved arrows that are right. */
    drawing: drawnMolecule.default(nothingDrawn),
  },
} as const;

/** A drawn chart, for a wide place and for a phone. The table behind it stays on the server. */
const chartPicture = z.object({
  /** SVG, in the page's own colors: `--sk-chart-1` and on for the groups. */
  wide: z.string(),
  narrow: z.string(),
  /** What it is, for the words with it and for people who can't see it. */
  shows: chartKind,
  what: z.string(),
  by: z.array(z.string()),
  /** What a bar or a point stands for, when that is more than one row. */
  middle: z.enum(["mean", "median", "total", "count"]).nullable(),
  error: chartLook.shape.error,
});

const givenWords = z
  .discriminatedUnion("as", [
    z.object({ as: z.literal("text"), text: z.string() }),
    z.object({ as: z.literal("drawing"), automaton: drawnAutomaton }),
  ])
  .nullable();

/** The same without the answer. */
export const askedWorkedFields = {
  automaton: {
    kind: z.literal("automaton"),
    symbols: z.array(z.string()),
    given: givenWords,
    deterministic: z.boolean(),
    fewest: z.boolean(),
    follows: z.string().nullable(),
  },
  language: {
    kind: z.literal("language"),
    symbols: z.array(z.string()),
    given: givenWords,
    form: languageForm,
    least: z.number().int(),
    follows: z.string().nullable(),
  },
  table: {
    kind: z.literal("table"),
    mode: tableMode,
    formulas: z.array(z.string()),
    letters: z.array(z.string()),
    /** The formulas to work out, in order. The rows go from all true to all false. */
    columns: z.array(z.string()),
  },
  proof: {
    kind: z.literal("proof"),
    premises: z.array(z.string()),
    conclusion: z.string(),
    off: z.array(z.string()),
  },
  counterexample: {
    kind: z.literal("counterexample"),
    premises: z.array(z.string()),
    conclusion: z.string(),
    /** Sentences to make true or false. Empty when there are names and predicates. */
    letters: z.array(z.string()),
    names: z.array(z.string()),
    predicates: z.array(z.object({ name: z.string(), places: z.number().int() })),
  },
  symbols: {
    kind: z.literal("symbols"),
    letters: z.array(z.object({ letter: z.string(), means: z.string() })),
  },
  reading: {
    kind: z.literal("reading"),
    drawn: chartPicture,
    ask: readingAsk,
    what: readingWhat,
    of: z.string(),
    /** The groups to choose from, for the one with the most or the least. */
    names: z.array(z.string()),
  },
  chart: {
    kind: z.literal("chart"),
    columns: chartTable,
    /** What to show, in the columns' names, for a question without words of its own. */
    task: z
      .object({
        show: z.enum(["middle", "count", "spread", "values", "relation", "change"]),
        what: z.string(),
        by: z.array(z.string()),
        middle: chartLook.shape.middle,
        error: chartLook.shape.error,
        trend: z.boolean(),
      })
      .nullable(),
  },
  test: {
    kind: z.literal("test"),
    columns: chartTable,
    /** What to find out, in the columns' names, for a question without words of its own. */
    task: z
      .object({
        sort: testSort,
        first: z.string(),
        second: z.string(),
        ranks: z.boolean(),
      })
      .nullable(),
  },
  solution: askedSolutionFields,
  diagram: askedDiagramFields,
  molecule: {
    kind: z.literal("molecule"),
    given: drawnMolecule,
    /** Whether the answer has sides that count, such as R or S. */
    sides: z.boolean(),
    told: z.boolean(),
  },
  stereo: {
    kind: z.literal("stereo"),
    /** Without wedges when they have to find the centers: wedges would give them away. */
    drawing: drawnMolecule,
    letters: z.boolean(),
  },
  mechanism: {
    kind: z.literal("mechanism"),
    /** Without its curved arrows. */
    drawing: drawnMolecule,
  },
} as const;

type Shape = typeof askedWorkedFields;
/** What is asked, whoever asks it: a teacher, the quiz master or a drill. */
export type AskedWork = {
  [Kind in WorkedKind]: z.infer<z.ZodObject<Shape[Kind]>>;
}[WorkedKind];

// ---------- Answers ----------

export const workedAnswers = [
  z.object({ kind: z.literal("automaton"), automaton: drawnAutomaton }),
  z.object({ kind: z.literal("language"), text: words(WORKED_MOST.grammar) }),
  z.object({
    kind: z.literal("table"),
    /** By column, then by row. Null where nothing is filled in. */
    cells: z.array(z.array(z.boolean().nullable()).max(16)).max(WORKED_MOST.columns),
    says: tableSays.nullable(),
  }),
  z.object({
    kind: z.literal("proof"),
    lines: z.array(proofLine).max(WORKED_MOST.lines),
  }),
  z.object({ kind: z.literal("counterexample"), world: smallWorld }),
  z.object({ kind: z.literal("symbols"), text: formula.trim() }),
  z.object({
    kind: z.literal("reading"),
    value: z.number().finite().nullable().default(null),
    name: words(140).nullable().default(null),
  }),
  z.object({ kind: z.literal("chart"), look: chartLook }),
  z.object({ kind: z.literal("test"), look: testLook }),
  solutionAnswer,
  diagramAnswer,
  z.object({ kind: z.literal("molecule"), drawing: drawnMolecule }),
  z.object({ kind: z.literal("stereo"), centers }),
  z.object({
    kind: z.literal("mechanism"),
    curves: z.array(drawnCurve).max(WORKED_MOST.curves),
  }),
] as const;
export const workedAnswer = z.discriminatedUnion("kind", workedAnswers);
export type WorkedAnswer = z.infer<typeof workedAnswer>;

/** A right answer, to show after marking. There can be many: this is one. */
export const workedKeys = [
  z.object({
    kind: z.literal("automaton"),
    automaton: drawnAutomaton.nullable(),
    text: z.string().nullable(),
  }),
  z.object({ kind: z.literal("language"), text: z.string() }),
  z.object({
    kind: z.literal("table"),
    cells: z.array(z.array(z.boolean())),
    says: tableSays,
  }),
  z.object({
    kind: z.literal("proof"),
    /** Null when none was found in time. */
    lines: z.array(proofLine).nullable(),
  }),
  z.object({ kind: z.literal("counterexample"), world: smallWorld.nullable() }),
  z.object({ kind: z.literal("symbols"), text: z.string() }),
  z.object({
    kind: z.literal("reading"),
    value: z.number().nullable(),
    name: z.string().nullable(),
    /** How far off still counts: nobody reads a chart to the last digit. */
    tolerance: z.number(),
  }),
  z.object({ kind: z.literal("chart"), look: chartLook }),
  z.object({ kind: z.literal("test"), look: testLook }),
  solutionKey,
  diagramKey,
  z.object({ kind: z.literal("molecule"), drawing: drawnMolecule }),
  /** With which way round each one is, for those that have wedges. */
  z.object({ kind: z.literal("stereo"), centers }),
  z.object({ kind: z.literal("mechanism"), curves: z.array(drawnCurve) }),
] as const;
export const workedKey = z.discriminatedUnion("kind", workedKeys);
export type WorkedKey = z.infer<typeof workedKey>;

// ---------- What was found ----------

/** What shows that an answer is right or not. The app puts it into words. */
export const evidence = z.discriminatedUnion("is", [
  /** A word the answer gets wrong, with the states an automaton goes through on it. */
  z.object({
    is: z.literal("word"),
    word: z.string(),
    /** Whether the student's answer accepts it. */
    accepts: z.boolean(),
    path: z.array(z.string()).nullable(),
  }),
  /** Not deterministic: two ways to go, or a step without reading when `symbol` is empty. */
  z.object({ is: z.literal("choice"), state: z.string(), symbol: z.string() }),
  z.object({
    is: z.literal("states"),
    states: z.number().int(),
    fewest: z.number().int(),
  }),
  z.object({ is: z.literal("no-start") }),
  /** The answer can't be read as what was asked. */
  z.object({ is: z.literal("unreadable") }),
  z.object({ is: z.literal("short"), least: z.number().int() }),
  /** Right as far as words up to this length say: grammars can't be compared for all of them. */
  z.object({ is: z.literal("up-to-length"), length: z.number().int() }),
  z.object({
    is: z.literal("cells"),
    /** Column and row of each one that is wrong or empty. */
    wrong: z.array(z.tuple([z.number().int(), z.number().int()])),
    says: z.boolean(),
  }),
  z.object({
    is: z.literal("lines"),
    /** The lines that don't follow, from 1, the premises counted. */
    wrong: z.array(z.number().int()),
    /** Whether the last line is the conclusion, outside every subproof. */
    ends: z.boolean(),
  }),
  /** No counterexample: a premise (from 1) that is false there, or a conclusion that is true. */
  z.object({ is: z.literal("premise"), premise: z.number().int() }),
  z.object({ is: z.literal("conclusion") }),
  /** A case where the student's sentence is true and the right one isn't, or the other way. */
  z.object({ is: z.literal("case"), world: smallWorld, holds: z.boolean() }),
  /** Right as far as cases with up to this many things say. */
  z.object({ is: z.literal("up-to-size"), size: z.number().int() }),
  /** The number is close enough to the one in the chart. */
  z.object({ is: z.literal("read"), value: z.number(), tolerance: z.number() }),
  /** The number is another one in the chart: of another group, or another part of the box. */
  z.object({
    is: z.literal("misread"),
    name: z.string().nullable(),
    what: readingWhat.nullable(),
  }),
  /** Each thing the chart has to have, and what the student's has. */
  z.object({
    is: z.literal("chart"),
    points: z.array(
      z.object({
        what: z.enum(["kind", "columns", "middle", "error", "trend"]),
        right: z.boolean(),
        given: z.string(),
      }),
    ),
  }),
  /** The same for a test. */
  z.object({
    is: z.literal("test"),
    points: z.array(
      z.object({
        what: z.enum(["sort", "columns", "same", "ranks"]),
        right: z.boolean(),
        given: z.string(),
      }),
    ),
  }),
  solutionEvidence,
  diagramEvidence,
  /** Each thing a drawn molecule has to have, and what the student's has. */
  z.object({
    is: z.literal("molecule"),
    points: z.array(
      z.object({
        what: z.enum([
          /** An atom with more bonds than it can have: `el`, how many and the most. */
          "room",
          /** Atoms that are too many (`given`) and too few (`needs`), such as "Br, 2 C". */
          "atoms",
          "hydrogens",
          "charge",
          /** The right atoms, joined in another way. */
          "joined",
          /** E or Z. */
          "double",
          /** R or S; `given` is empty without a wedge. */
          "center",
          /** Wedges that differ where there is no R or S to name. */
          "wedges",
          /** Molecules that are too many, or aren't there yet. */
          "extra",
          "missing",
        ]),
        right: z.boolean(),
        /** The atom it is about, and the element beside it that it is known by. */
        el: z.string(),
        near: z.string(),
        given: z.string(),
        needs: z.string(),
      }),
    ),
    /** The atoms to look at again. */
    atoms: z.array(z.string()),
  }),
  /** Stereocenters by atom: found, not one, turned the other way, and how many are left. */
  z.object({
    is: z.literal("centers"),
    right: z.array(z.string()),
    wrong: z.array(z.string()),
    turned: z.array(z.string()),
    missing: z.number().int(),
  }),
  /** What curved arrows do. */
  z.object({
    is: z.literal("arrows"),
    moves: z.array(
      z.object({
        what: z.enum(["forms", "breaks"]),
        /** The atoms at both ends, and the one that gets the electrons. */
        a: z.string(),
        b: z.string(),
        to: z.string(),
        /** Another line beside one that stays. */
        more: z.boolean(),
        right: z.boolean(),
      }),
    ),
    /** Bonds that still have to form or break. */
    missing: z.number().int(),
    problems: z.array(
      z.object({
        what: z.enum(["no-pair", "nowhere", "room"]),
        el: z.string(),
        has: z.number().int(),
        most: z.number().int(),
      }),
    ),
    /** The arrows that go wrong. */
    curves: z.array(z.string()),
    /** What the arrows make that isn't in the reaction, as formulas. */
    gives: z.array(z.string()),
  }),
  /** It took too long to tell. Never counted as wrong. */
  z.object({ is: z.literal("undecided") }),
]);
export type Evidence = z.infer<typeof evidence>;

/** What marking one says next to its verdict. */
export const workedFound = z.object({
  evidence: evidence.nullable(),
  /** Right for the student's own earlier part, which wasn't. */
  followed: z.boolean(),
});
export type WorkedFound = z.infer<typeof workedFound>;

// ---------- What can be wrong with a question ----------

/** Why a question can't be asked: the engines work out every answer before a student sees it. */
export const workedProblem = z.enum([
  "no_answer",
  /** The expression, grammar or formula can't be read. */
  "unreadable",
  /** One of the words that has to be accepted isn't, or one that has to be rejected is. */
  "words_differ",
  /** The language has no words, or every word. */
  "nothing_to_find",
  /** More letters, columns or states than fit. */
  "too_large",
  /** Nothing proves it: there is a counterexample. */
  "not_valid",
  /** There is no counterexample: the argument is valid. */
  "is_valid",
  /** A letter in the formula that isn't explained, or one explained that isn't in it. */
  "letters_differ",
  /** Nothing can be drawn of the table. */
  "no_chart",
  /** The table can't answer it: too few rows, or a column that doesn't fit. */
  "no_test",
  /** The group to read isn't in the chart. */
  "not_in_chart",
  /** Two groups are too close to tell which has the most. */
  "too_close",
  /** An atom in the drawing has more bonds than it can have. */
  "too_many_bonds",
  /** The molecule has no stereocenters. */
  "no_centers",
  /** A stereocenter has no wedge, so nothing says whether it is R or S. */
  "no_wedge",
  /** No reaction arrow with something before and after it. */
  "no_reaction",
  /** No curved arrows yet. */
  "no_arrows",
  /** The curved arrows don't give what is drawn after the arrow. */
  "arrows_differ",
  /** The question doesn't fit the formula: an equation has no derivative. */
  "misfit",
  /** Nothing solves it, or everything does. */
  "no_solution",
  /** The engine can't work the answer out: the teacher has to write it. */
  "unsolved",
  /** The teacher's answer isn't what the formula gives, or a line of their own way is wrong. */
  "answer_differs",
  "way_wrong",
  /** Two boxes have the same text, or one has none. */
  "same_boxes",
  /** An arrow has no word where the others do. */
  "no_word",
  /** The part it follows isn't an earlier one that it can use. */
  "no_earlier_part",
  /** The words that change aren't in the question and its answer. */
  "versions_same",
  /** One of the versions doesn't work. */
  "version_wrong",
]);
export type WorkedProblem = z.infer<typeof workedProblem>;
