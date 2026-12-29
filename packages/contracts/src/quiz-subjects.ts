// Which field a course is in, read from its name, and which kinds of question fit each field.
// The quiz master shapes its questions by the field; Primer offers the kinds that fit it first.

import type { QuizKind, QuizSubject } from "./index.js";

/** Words in a degree's or course's name that point to a pack, the strongest first. */
const CLUES: Array<[QuizSubject, RegExp]> = [
  [
    "logic",
    /\b(logic|logics|logical|logica|logik|logique|lógica)\b|critical thinking|kritisch denken|argumentation/i,
  ],
  [
    "maths",
    /statisti|math|wiskunde|calculus|algebra|probab|data science|econometr|methode|methods|stochast|analysis\b|analyse\b|numeric/i,
  ],
  [
    "computing",
    /comput(?!ational)|informati(k|ca|que)|informática|programm|programación|software|algorit|automata|automat(en|es)\b|formal(e|es)? (language|talen|sprache)|compiler|data structure|datastructur/i,
  ],
  [
    "physics",
    /physic|natuurkunde|mechanic|engineer|electr|thermo|quantum|optic|astro/i,
  ],
  ["chemistry", /chemi|scheikunde|biochem|pharma/i],
  ["economics", /econom|business|financ|account|market|management|bedrijf/i],
  ["law", /\blaw\b|legal|rechten|recht\b|jurispr|juridi|\bjus\b/i],
  [
    "biology",
    /biolog|medic|genetic|anatom|physiolog|neuro|ecolog|cell|health|nursing|geneesk/i,
  ],
  [
    "social",
    /psycholog|sociolog|politic|anthropol|education|pedagog|communicat|social/i,
  ],
  [
    "humanities",
    /histor|philosoph|literat|language|linguist|art\b|music|theolog|classic|geschied|filosof|letter/i,
  ],
];

/**
 * The pack for a course: from its own name first ("Statistics with R" in a psychology bachelor is
 * maths), then the degree's, else general.
 */
export function pickSubject(course: string, degree: string): QuizSubject {
  for (const name of [course, degree]) {
    for (const [subject, clue] of CLUES) if (clue.test(name)) return subject;
  }
  return "general";
}

/** Every field that the names point to: "Statistics for psychology" is in two. */
export function subjectsIn(...names: string[]): QuizSubject[] {
  return CLUES.filter(([, clue]) => names.some((name) => clue.test(name))).map(
    ([subject]) => subject,
  );
}

/** The kinds that fit any field. */
const ANY: QuizKind[] = ["choice", "short", "order", "match"];

/** The kinds that fit a field, next to those that fit any. */
const FITTING: Record<QuizSubject, QuizKind[]> = {
  maths: [
    "number",
    "equation",
    "solution",
    "sketch",
    "label",
    "reading",
    "chart",
    "test",
  ],
  physics: [
    "number",
    "equation",
    "solution",
    "sketch",
    "label",
    "diagram",
    "reading",
    "chart",
  ],
  chemistry: [
    "number",
    "equation",
    "solution",
    "label",
    "reading",
    "chart",
    "molecule",
    "stereo",
    "mechanism",
  ],
  biology: ["number", "label", "diagram", "reading", "chart", "test"],
  social: ["number", "label", "diagram", "reading", "chart", "test"],
  economics: [
    "number",
    "equation",
    "solution",
    "sketch",
    "label",
    "diagram",
    "reading",
    "chart",
    "test",
  ],
  law: ["label", "diagram"],
  humanities: ["label", "diagram"],
  computing: [
    "number",
    "equation",
    "solution",
    "label",
    "diagram",
    "automaton",
    "language",
    "table",
    "proof",
    "counterexample",
    "symbols",
  ],
  logic: ["label", "table", "proof", "counterexample", "symbols"],
  general: [
    "number",
    "equation",
    "solution",
    "sketch",
    "label",
    "diagram",
    "reading",
    "chart",
  ],
};

/** The kinds of question that fit a course in these fields. */
export function kindsFor(subjects: readonly QuizSubject[]): QuizKind[] {
  const fields: readonly QuizSubject[] = subjects.length ? subjects : ["general"];
  return [...new Set([...ANY, ...fields.flatMap((subject) => FITTING[subject])])];
}
