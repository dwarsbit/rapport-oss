// A worked solution: a student gets from a formula to an answer, a step on each line. Formula's
// engine marks every line (apps/api/src/checking/solutions.ts), so any right way counts.

import { z } from "zod";
import { itemId, words } from "./primer-text.js";

export const SOLUTION_MOST = {
  latex: 600,
  lines: 20,
  name: 20,
} as const;

/** What students do with the formula they start from. */
export const solutionGoal = z.enum([
  "solve",
  "calculate",
  "simplify",
  "expand",
  "factor",
  "derive",
  "integrate",
]);
export type SolutionGoal = z.infer<typeof solutionGoal>;

const latex = words(SOLUTION_MOST.latex);

/** What someone writes to ask one. Formulas are LaTeX. */
export const solutionFields = {
  kind: z.literal("solution"),
  goal: solutionGoal.default("solve"),
  /** What students start from: an equation, several with commas between them, or a formula. */
  from: latex.default(""),
  /** The letter to solve for, or to take the derivative by. */
  name: words(SOLUTION_MOST.name).default(""),
  /** The teacher's own answer. Empty: the engine works it out. */
  answer: latex.default(""),
  /** One way to get there, for students to see afterwards. Empty: the engine's. */
  way: z.array(latex).max(SOLUTION_MOST.lines).default([]),
  /** Whether the answer needs a step before it. */
  steps: z.boolean().default(true),
  /**
   * An earlier part whose formula this one uses, such as W = … of part a. A mistake there doesn't
   * count twice: what is right for the student's own formula is right.
   */
  follows: itemId.nullable().default(null),
  /** The right formula of that part. The server fills it in. */
  uses: latex.default(""),
};

/** The same without the answer. */
export const askedSolutionFields = {
  kind: z.literal("solution"),
  goal: solutionGoal,
  name: z.string(),
  /** The first line of the work. */
  from: z.string(),
  steps: z.boolean(),
  /** The part whose formula it uses, and the letter that stands for it. */
  follows: z.string().nullable(),
  uses: z.string().nullable(),
};

export const solutionAnswer = z.object({
  kind: z.literal("solution"),
  lines: z.array(latex).max(SOLUTION_MOST.lines),
});

export const solutionKey = z.object({
  kind: z.literal("solution"),
  answer: z.string(),
  /** One way to get there, the answer last. */
  way: z.array(z.string()),
});

/** The step that went wrong, when it can be told. */
export const solutionSlip = z.enum([
  "other-root",
  "divided",
  "squared",
  "sign",
  "turn",
]);
export type SolutionSlip = z.infer<typeof solutionSlip>;

/** The line that a wrong one doesn't follow from, from 0; −1 is the first line it was given. */
const from = z.number().int();
/** An answer such as x = 1, as LaTeX; null when it is one with letters. */
const value = z.string().nullable();
const size = z.tuple([z.number().int(), z.number().int()]);

/** What was found about one line. */
export const lineMark = z.discriminatedUnion("is", [
  z.object({ is: z.literal("empty") }),
  z.object({ is: z.literal("right"), rounded: z.boolean() }),
  /** It says what a new letter stands for. */
  z.object({ is: z.literal("noted") }),
  /** Nobody can tell. Never counted as wrong. */
  z.object({ is: z.literal("unknown") }),
  z.object({ is: z.literal("unread") }),
  z.object({
    is: z.literal("loses"),
    value,
    slip: solutionSlip.nullable(),
    /** It has other answers, not only fewer. */
    both: z.literal(true).optional(),
    from,
  }),
  z.object({ is: z.literal("adds"), value, slip: solutionSlip.nullable(), from }),
  /** An answer that came in on the way, and doesn't fit the first line. */
  z.object({ is: z.literal("extra"), value }),
  /** The two lines have other values where they were tried, such as at x = 1. */
  z.object({
    is: z.literal("differs"),
    at: z.string().nullable(),
    before: z.number().nullable(),
    after: z.number().nullable(),
    /** What the values are of: a cell of a matrix (row and column), or the slope. */
    of: z.union([size, z.literal("slope")]).nullable(),
    from,
  }),
  z.object({ is: z.literal("size"), before: size, after: size, from }),
]);
export type LineMark = z.infer<typeof lineMark>;

/** Whether a line has a mistake in it. */
export const isWrongLine = ({ is }: LineMark): boolean =>
  ["loses", "adds", "extra", "differs", "size"].includes(is);

/** What was found in a worked solution, line by line. */
export const solutionEvidence = z.object({
  is: z.literal("solution"),
  lines: z.array(lineMark),
  /** Whether it ends at the answer. Null when nobody can tell. */
  reached: z.boolean().nullable(),
  /** The last line says the same as the answer, but there is more to do. */
  unfinished: z.boolean(),
  /** How many of several answers it has. */
  found: z
    .object({ right: z.number().int(), of: z.number().int() })
    .nullable()
    .default(null),
  /** An integral without its + C, which still counts. */
  noConstant: z.boolean(),
  /** Whether it shows a step before the answer, where it has to. */
  shown: z.boolean(),
});
export type SolutionEvidence = z.infer<typeof solutionEvidence>;
