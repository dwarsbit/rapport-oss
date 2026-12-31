// Primer's Create side: the quizzes a teacher writes, and how students answer them. A quiz is
// questions and exercises (a shared text with questions under it). The teacher works on a draft;
// publishing keeps it as a version, and every try stays on the version it started with. Right
// answers stay on the server until a question is marked (apps/api/src/primer-quizzes.ts).
//
// Text in a quiz is plain text with maths between $…$, never HTML.

import { z } from "zod";
import { EMAIL_DOMAINS_MOST, emailDomain } from "./email-domains.js";
import { itemId, words, workTitle } from "./primer-text.js";
import {
  askedWorkedFields,
  questionVersions,
  workedAnswers,
  workedFields,
  workedFound,
  workedKeys,
  workedKinds,
  workedProblem,
  type WordsOf,
} from "./worked-questions.js";
import { SOLUTION_MOST, solutionEvidence, solutionFields } from "./worked-solutions.js";

/** The most quizzes one person keeps. */
export const PRIMER_QUIZ_MOST = 500;
/** The most questions in a quiz, each part of an exercise counted. */
export const PRIMER_QUIZ_MOST_QUESTIONS = 100;
/** The most characters a quiz has as JSON. */
export const PRIMER_QUIZ_MOST_CHARACTERS = 500_000;
/** Totals show from this many students on, when they answer without an account. */
export const PRIMER_QUIZ_TOTALS_FROM = 5;
/** The most blanks in one text. */
export const PRIMER_QUIZ_MOST_BLANKS = 50;

/** The kinds of question a teacher can write. */
export const teacherQuestionKinds = [
  "choice",
  "short",
  "blanks",
  "number",
  "equation",
  "order",
  "match",
  ...workedKinds,
] as const;
export const teacherQuestionKind = z.enum(teacherQuestionKinds);
export type TeacherQuestionKind = z.infer<typeof teacherQuestionKind>;

// ---------- What the teacher writes ----------
//
// A draft may be unfinished: quizProblems says what is missing before it can be published.

/** A picture with a question or an exercise, uploaded to the quiz first. */
export const quizPicture = z.object({
  id: z.string().regex(/^[a-f0-9]{32}$/),
  /** What it shows, for students who can't see it. */
  alt: words(500).default(""),
});
export type QuizPicture = z.infer<typeof quizPicture>;

/** The most bytes an uploaded picture has. The server keeps a smaller copy. */
export const PRIMER_QUIZ_PICTURE_BYTES = 10 * 1024 * 1024;

/** Where a picture is, on the API's address. */
export const quizPicturePath = (id: string) => `/api/primer/quiz-pictures/${id}`;

/** POST /api/primer/quizzes/:id/pictures, with the picture as the body. */
export const quizPictureResponse = z.object({ id: z.string() });
export type QuizPictureResponse = z.infer<typeof quizPictureResponse>;

const questionBase = {
  /** Made by the app and kept for as long as the question is: totals follow it. */
  id: itemId,
  prompt: words(4000).default(""),
  picture: quizPicture.nullable().default(null),
  /** Shown when the student asks for it; empty for none. */
  hint: words(1000).default(""),
  /** The worked solution, or why the answer is right: shown with the right answer. */
  solution: words(4000).default(""),
};

const workedBase = {
  ...questionBase,
  /** For a question that differs from one student to the next. */
  versions: questionVersions.default({ from: "", to: [] }),
};

export const teacherQuestion = z.discriminatedUnion("kind", [
  z.object({
    ...questionBase,
    kind: z.literal("choice"),
    choices: z
      .array(
        z.object({
          text: words(500),
          right: z.boolean().default(false),
          /** Shown to a student who picks this one. */
          note: words(500).default(""),
        }),
      )
      .max(8)
      .default([]),
  }),
  /** The student compares their answer with this one, and ticks the marking points it has. */
  z.object({
    ...questionBase,
    kind: z.literal("short"),
    answer: words(4000).default(""),
    points: z.array(words(300)).max(10).default([]),
  }),
  z.object({
    ...questionBase,
    kind: z.literal("blanks"),
    /** Text with gaps as {{answer}} or {{answer|another}}, as in Cursive. */
    text: words(4000).default(""),
  }),
  z.object({
    ...questionBase,
    kind: z.literal("number"),
    value: z.number().finite().nullable().default(null),
    unit: words(40).default(""),
    /** How far off still counts as right. */
    tolerance: z.number().finite().nonnegative().default(0),
  }),
  z.object({
    ...questionBase,
    kind: z.literal("equation"),
    latex: words(600).default(""),
  }),
  z.object({
    ...questionBase,
    kind: z.literal("order"),
    /** In the right order. */
    items: z.array(words(500)).max(10).default([]),
  }),
  z.object({
    ...questionBase,
    kind: z.literal("match"),
    pairs: z
      .array(z.object({ left: words(300), right: words(300) }))
      .max(10)
      .default([]),
  }),
  z.object({ ...workedBase, ...workedFields.automaton }),
  z.object({ ...workedBase, ...workedFields.language }),
  z.object({ ...workedBase, ...workedFields.table }),
  z.object({ ...workedBase, ...workedFields.proof }),
  z.object({ ...workedBase, ...workedFields.counterexample }),
  z.object({ ...workedBase, ...workedFields.symbols }),
  z.object({ ...workedBase, ...workedFields.reading }),
  z.object({ ...workedBase, ...workedFields.chart }),
  z.object({ ...workedBase, ...workedFields.test }),
  z.object({ ...workedBase, ...workedFields.solution }),
  z.object({ ...workedBase, ...workedFields.diagram }),
  z.object({ ...workedBase, ...workedFields.molecule }),
  z.object({ ...workedBase, ...workedFields.stereo }),
  z.object({ ...workedBase, ...workedFields.mechanism }),
]);
export type TeacherQuestion = z.infer<typeof teacherQuestion>;

/** A shared text (a case, data, a problem) with questions a, b, c… under it. */
export const teacherExercise = z.object({
  id: itemId,
  kind: z.literal("exercise"),
  title: words(200).default(""),
  text: words(8000).default(""),
  picture: quizPicture.nullable().default(null),
  parts: z.array(teacherQuestion).max(20).default([]),
});
export type TeacherExercise = z.infer<typeof teacherExercise>;

export const teacherQuizItem = z.union([teacherQuestion, teacherExercise]);
export type TeacherQuizItem = z.infer<typeof teacherQuizItem>;

/** The questions of a quiz in order, an exercise's parts in its place. */
export const questionsOf = (items: TeacherQuizItem[]): TeacherQuestion[] =>
  items.flatMap((item) => (item.kind === "exercise" ? item.parts : [item]));

export const teacherQuizContent = z
  .object({
    /** What students read before they start. */
    description: words(2000).default(""),
    items: z.array(teacherQuizItem).max(PRIMER_QUIZ_MOST_QUESTIONS).default([]),
  })
  .superRefine((quiz, ctx) => {
    const ids = [
      ...quiz.items.map((item) => item.id),
      ...quiz.items.flatMap((item) =>
        item.kind === "exercise" ? item.parts.map((part) => part.id) : [],
      ),
    ];
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: "custom", message: "Two questions have the same id." });
    if (questionsOf(quiz.items).length > PRIMER_QUIZ_MOST_QUESTIONS)
      ctx.addIssue({
        code: "custom",
        message: `A quiz has at most ${PRIMER_QUIZ_MOST_QUESTIONS} questions.`,
      });
    if (JSON.stringify(quiz).length > PRIMER_QUIZ_MOST_CHARACTERS)
      ctx.addIssue({
        code: "custom",
        message: "This quiz is too long. Split it into two.",
      });
  });
export type TeacherQuizContent = z.infer<typeof teacherQuizContent>;

/**
 * A blanks text as the words around its gaps, and what each gap takes. The syntax is Cursive's
 * (splitBlanks in packages/editor); an empty gap stays text.
 */
export function quizBlanks(text: string): { parts: string[]; gaps: string[][] } {
  const parts: string[] = [];
  const gaps: string[][] = [];
  let at = 0;
  for (const match of text.matchAll(/\{\{([^{}]*)\}\}/g)) {
    const answers = match[1]!
      .split("|")
      .map((answer) => answer.trim())
      .filter(Boolean);
    if (!answers.length) continue;
    parts.push(text.slice(at, match.index));
    gaps.push(answers);
    at = match.index + match[0].length;
  }
  parts.push(text.slice(at));
  return { parts, gaps };
}

/** Why a quiz can't be published yet. */
export const quizProblem = z.enum([
  /** The quiz has no questions, or an exercise has none. */
  "no_questions",
  /** A question or an exercise without its text. */
  "no_prompt",
  /** Fewer than two choices, items or pairs. */
  "too_few",
  /** One of the choices, items or pairs is empty. */
  "empty_one",
  /** Two choices, items or left sides are the same. */
  "same_twice",
  "no_right_choice",
  "no_answer",
  /** A blanks text without a gap. */
  "no_blanks",
  "too_many_blanks",
  /** What only the engines can tell, once they looked (apps/api/src/checking). */
  ...workedProblem.exclude(["no_answer"]).options,
]);
export type QuizProblem = z.infer<typeof quizProblem>;

function rowsProblem(rows: string[]): QuizProblem | null {
  if (rows.length < 2) return "too_few";
  const texts = rows.map((row) => row.trim());
  if (texts.some((row) => !row)) return "empty_one";
  return new Set(texts).size === texts.length ? null : "same_twice";
}

/** What keeps one question from being published, or null. */
export function questionProblem(question: TeacherQuestion): QuizProblem | null {
  // A blanks text is a question of its own; the line above it may stay empty.
  if (question.kind !== "blanks" && !question.prompt.trim()) return "no_prompt";
  return answerProblem(question);
}

/** What its answer still needs, whether or not it has its text yet. */
export function answerProblem(question: TeacherQuestion): QuizProblem | null {
  switch (question.kind) {
    case "choice":
      return (
        rowsProblem(question.choices.map((choice) => choice.text)) ??
        (question.choices.some((choice) => choice.right) ? null : "no_right_choice")
      );
    case "short":
      return question.answer.trim() || question.points.some((point) => point.trim())
        ? null
        : "no_answer";
    case "blanks": {
      if (!question.text.trim()) return "no_prompt";
      const { gaps } = quizBlanks(question.text);
      if (!gaps.length) return "no_blanks";
      return gaps.length > PRIMER_QUIZ_MOST_BLANKS ? "too_many_blanks" : null;
    }
    case "number":
      return question.value === null ? "no_answer" : null;
    case "equation":
      return question.latex.trim() ? null : "no_answer";
    case "order":
      return rowsProblem(question.items);
    case "match":
      return (
        rowsProblem(question.pairs.map((pair) => pair.left)) ??
        (question.pairs.some((pair) => !pair.right.trim()) ? "empty_one" : null)
      );
    case "automaton":
    case "language":
      // The words of an earlier part are the answer to this one.
      return question.follows || hasWords(question.language) ? null : "no_answer";
    case "symbols":
      return question.formula.trim() ? null : "no_answer";
    case "reading":
      return question.columns.length && (question.ask !== "value" || question.of.trim())
        ? null
        : "no_answer";
    case "chart":
      return question.columns.length ? null : "no_answer";
    case "test": {
      const { first, second } = question.look;
      return question.columns.length && first !== null && second !== null
        ? null
        : "no_answer";
    }
    case "solution":
      return question.from.trim() ? null : "no_answer";
    case "diagram":
      return question.boxes.length && question.arrows.length ? null : "no_answer";
    case "molecule":
    case "stereo":
    case "mechanism":
      return question.drawing.atoms.length ? null : "no_answer";
    default:
      return question.conclusion.trim() &&
        (question.kind !== "table" ||
          question.mode !== "compare" ||
          question.premises[0]?.trim())
        ? null
        : "no_answer";
  }
}

const hasWords = (language: WordsOf) =>
  language.as === "automaton"
    ? language.automaton.states.length > 0
    : language.text.trim() !== "";

/** Everything to finish before a quiz can be published; `id` is null for the quiz itself. */
export function quizProblems(
  content: TeacherQuizContent,
): Array<{ id: string | null; problem: QuizProblem }> {
  const found: Array<{ id: string | null; problem: QuizProblem }> = [];
  if (!content.items.length) found.push({ id: null, problem: "no_questions" });
  const check = (question: TeacherQuestion) => {
    const problem = questionProblem(question);
    if (problem) found.push({ id: question.id, problem });
  };
  for (const item of content.items) {
    if (item.kind !== "exercise") {
      check(item);
      continue;
    }
    if (!item.text.trim()) found.push({ id: item.id, problem: "no_prompt" });
    if (!item.parts.length) found.push({ id: item.id, problem: "no_questions" });
    item.parts.forEach(check);
  }
  return found;
}

/**
 * When students see the right answers: after each question, once they finish, or once they
 * finished and the due date has passed.
 */
export const quizReveal = z.enum(["each", "end", "due"]);
export type QuizReveal = z.infer<typeof quizReveal>;

/** A quiz in the teacher's list. */
export const teacherQuizSummary = z.object({
  id: z.string(),
  title: z.string(),
  /** Its questions, each part of an exercise counted. */
  questions: z.number().int().nonnegative(),
  /** The newest published version; 0 before the first. */
  version: z.number().int().nonnegative(),
  /** The draft has changes that aren't published. */
  changed: z.boolean(),
  /** Whether students can start it: it is shared with a class, or with anyone with the link. */
  shared: z.boolean(),
  /** Students who answered something, over everyone it was shared with. */
  answered: z.number().int().nonnegative(),
  /** Shuffle the choices for each student. Items to order and to match always are. */
  shuffle: z.boolean(),
  /** ISO 8601 */
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type TeacherQuizSummary = z.infer<typeof teacherQuizSummary>;

export const teacherQuizzesResponse = z.object({
  quizzes: z.array(teacherQuizSummary),
});
export type TeacherQuizzesResponse = z.infer<typeof teacherQuizzesResponse>;

/** A quiz as its teacher edits it. */
export const teacherQuiz = teacherQuizSummary.extend({
  /** Goes up with every change to the title or the questions. */
  revision: z.number().int().positive(),
  content: teacherQuizContent,
});
export type TeacherQuiz = z.infer<typeof teacherQuiz>;

/** POST /api/primer/quizzes: a new quiz. */
export const teacherQuizRequest = z.object({
  title: workTitle,
  content: teacherQuizContent.default({ description: "", items: [] }),
  shuffle: z.boolean().default(true),
});
export type TeacherQuizRequest = z.input<typeof teacherQuizRequest>;

/** PATCH /api/primer/quizzes/:id. A new title or new questions come with the revision they change. */
export const teacherQuizChange = z
  .object({
    revision: z.number().int().positive().optional(),
    title: workTitle.optional(),
    content: teacherQuizContent.optional(),
    shuffle: z.boolean().optional(),
  })
  .refine(
    ({ title, content, revision }) =>
      revision !== undefined || (title === undefined && content === undefined),
    "Say which revision this changes.",
  );
export type TeacherQuizChange = z.input<typeof teacherQuizChange>;

/** POST /api/primer/quizzes/:id/publish: the draft at this revision becomes the next version. */
export const teacherQuizPublish = z.object({ revision: z.number().int().positive() });
export type TeacherQuizPublish = z.infer<typeof teacherQuizPublish>;

// ---------- Sharing ----------
//
// A quiz is shared with anyone with its link, and with any of the teacher's classes. Each has an
// address of its own, so its dates, settings and answers stay apart.

/** The most classes one person keeps on a plan without a limit. */
export const PRIMER_CLASS_MOST = 200;

/** The most students in one class on a plan without a limit. */
export const PRIMER_CLASS_STUDENTS_MOST = 2000;

/**
 * Who answers a quiz: anyone, without saying who they are, or students of a class with a student
 * account (students.ts).
 */
export const quizWho = z.enum(["anyone", "students"]);
export type QuizWho = z.infer<typeof quizWho>;

/** A topic of the Waypoint course a class is linked to. */
export const quizTopic = z.object({
  /** Its id in the course's template, by which students' own copies have it. Empty for none. */
  id: z
    .string()
    .max(40)
    .regex(/^[A-Za-z0-9_-]*$/),
  title: words(300).trim().min(1),
});
export type QuizTopic = z.infer<typeof quizTopic>;

/** What a teacher gives a class. */
export const workKind = z.enum(["quiz", "assignment"]);
export type WorkKind = z.infer<typeof workKind>;

/**
 * A quiz as it is shared with a class, or with anyone with the link. An assignment is shared in
 * the same way (primer-assignments.ts), always with a class and with student accounts.
 */
export const quizShare = z.object({
  id: z.string(),
  /** The quiz's id, or the assignment's. */
  quiz: z.string(),
  /** Null for anyone with the link. */
  class: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** Its address: "https://scholark.it/@sam/regression-assumptions". */
  url: z.string(),
  /** Whether students can start it. */
  open: z.boolean(),
  who: quizWho,
  /** With student accounts: whether the student number is asked for. */
  askNumber: z.boolean(),
  /** With student accounts: the email domains that are let in. Empty for any. */
  emailDomains: z.array(z.string()),
  reveal: quizReveal,
  /** ISO 8601: students can start from here on. */
  opens: z.string().nullable(),
  /** ISO 8601. A quiz stays open after it. */
  due: z.string().nullable(),
  /** In a class linked to a Waypoint course: the topic it is about. */
  topic: quizTopic.nullable(),
  /** ISO 8601 */
  sharedAt: z.string(),
  /** Students who answered something, or handed in the assignment. */
  answered: z.number().int().nonnegative(),
});
export type QuizShare = z.infer<typeof quizShare>;

/** GET /api/primer/quizzes/:id/shares */
export const quizSharesResponse = z.object({ shares: z.array(quizShare) });
export type QuizSharesResponse = z.infer<typeof quizSharesResponse>;

const moment = z.iso.datetime({ offset: true });

/** Dates that can go together, and answers that show after a date there is. */
export const quizDatesFit = (share: {
  reveal: QuizReveal;
  opens: string | null;
  due: string | null;
}) =>
  (share.reveal !== "due" || share.due !== null) &&
  (!share.opens || !share.due || Date.parse(share.opens) < Date.parse(share.due));

/**
 * POST /api/primer/quizzes/:id/shares: the draft at this revision becomes the newest version,
 * and students can start it.
 */
export const quizShareRequest = z
  .object({
    revision: z.number().int().positive(),
    /** Null for anyone with the link. */
    class: z.string().max(40).nullable().default(null),
    who: quizWho.default("anyone"),
    askNumber: z.boolean().default(false),
    emailDomains: z.array(emailDomain).max(EMAIL_DOMAINS_MOST).default([]),
    reveal: quizReveal.default("each"),
    opens: moment.nullable().default(null),
    due: moment.nullable().default(null),
    topic: quizTopic.nullable().default(null),
  })
  .refine(quizDatesFit, "The due date comes after the day it opens.");
export type QuizShareRequest = z.input<typeof quizShareRequest>;

/** PATCH /api/primer/quiz-shares/:id. `who` can't change once someone answered. */
export const quizShareChange = z.object({
  open: z.boolean().optional(),
  who: quizWho.optional(),
  askNumber: z.boolean().optional(),
  emailDomains: z.array(emailDomain).max(EMAIL_DOMAINS_MOST).optional(),
  reveal: quizReveal.optional(),
  opens: moment.nullable().optional(),
  due: moment.nullable().optional(),
  topic: quizTopic.nullable().optional(),
});
export type QuizShareChange = z.infer<typeof quizShareChange>;

/** A course in one of the teacher's Waypoint study plans. */
export const classCourse = z.object({
  project: z.string().min(1).max(64),
  /** Its file in the study plan: "2026–27/Statistics with R.md". */
  course: words(400).min(1),
  title: words(300).trim().min(1),
});
export type ClassCourse = z.infer<typeof classCourse>;

/**
 * Who can join a course: "link" for anyone who has its link or that of its work, "list" for the
 * people the teacher put on its list. Those who are in it already stay.
 */
export const COURSE_JOINING = ["link", "list"] as const;
export const courseJoining = z.enum(COURSE_JOINING);
export type CourseJoining = z.infer<typeof courseJoining>;

/**
 * A course: the work a teacher gives a group of students, with a page of its own. It is a "class"
 * in the code and the addresses, from before Courses (courses.ts) was there.
 */
export const primerClass = z.object({
  id: z.string(),
  name: z.string(),
  /** Its page, with all work that is open: "https://scholark.it/@sam/statistics-with-r". */
  url: z.string(),
  /** How many quizzes and assignments it has. */
  quizzes: z.number().int().nonnegative(),
  /** Students who joined it with a student account, and those the teacher listed. */
  students: z.number().int().nonnegative(),
  /** The Waypoint course it follows: work goes by its weeks and topics. */
  waypoint: classCourse.nullable(),
  /** The Cursive project whose site is the course's: signing in there joins the course. */
  site: z.object({ project: z.string(), title: z.string() }).nullable(),
  joining: courseJoining,
  createdAt: z.string(),
});
export type PrimerClass = z.infer<typeof primerClass>;

/** GET /api/primer/classes, by name. */
export const primerClassesResponse = z.object({
  classes: z.array(primerClass),
  /** The most the plan has room for; null for no limit. */
  most: z.number().int().nullable(),
  /** The most students in each; null for no limit. */
  mostStudents: z.number().int().nullable(),
  /** Whether this server has student accounts. */
  studentAccounts: z.boolean(),
});
export type PrimerClassesResponse = z.infer<typeof primerClassesResponse>;

const className = words(120).trim().min(1);

/** POST /api/primer/classes */
export const primerClassRequest = z.object({
  name: className,
  /**
   * A class to start from: the new one has its work, not shared yet and without dates, and
   * follows the same course. Its students stay behind.
   */
  from: z.string().max(40).nullable().default(null),
  /** Left out, these are the earlier class's, or none and "link". */
  waypoint: classCourse.nullable().optional(),
  site: z.string().min(1).max(64).nullable().optional(),
  joining: courseJoining.optional(),
});
export type PrimerClassRequest = z.input<typeof primerClassRequest>;

/**
 * PATCH /api/primer/classes/:id. Linking a site puts who learned on it in the class, as far as
 * they may join. 409 "site_closed" while the site is only for this class's students and the change
 * would open it or leave it to nobody.
 */
export const primerClassChange = z.object({
  name: className.optional(),
  waypoint: classCourse.nullable().optional(),
  /** A Cursive project of the teacher. */
  site: z.string().min(1).max(64).nullable().optional(),
  joining: courseJoining.optional(),
});
export type PrimerClassChange = z.infer<typeof primerClassChange>;

/** GET /api/primer/classes/:id: a class with its work, the first due first. */
export const primerClassResponse = primerClass.extend({
  /** The teacher's template with its Waypoint course, through which students get the due dates. */
  template: z.object({ name: z.string(), url: z.string() }).nullable(),
  work: z.array(
    z.object({
      share: quizShare,
      kind: workKind,
      title: z.string(),
      /** A quiz's questions; 0 for an assignment. */
      questions: z.number().int().nonnegative(),
      /** What an assignment is graded out of; 0 for a quiz. */
      points: z.number().int().nonnegative(),
      /** Work handed in for an assignment and not given back yet. */
      toGrade: z.number().int().nonnegative(),
      /** Answers that were right on the first try, in percent; null below PRIMER_QUIZ_TOTALS_FROM. */
      right: z.number().int().min(0).max(100).nullable(),
    }),
  ),
});
export type PrimerClassResponse = z.infer<typeof primerClassResponse>;

// ---------- What the student sees ----------

/** What a page asks of a student account, and where it is. */
export const askedAccount = z.object({
  /** The quiz or assignment as a studentPlace. */
  place: z.string(),
  askNumber: z.boolean(),
  emailDomains: z.array(z.string()),
  /** Where the student's own requests go. Ends in a slash. */
  student: z.string(),
  /** My courses. */
  results: z.string(),
  /** Signing in with a Scholarkit account. */
  signIn: z.string(),
});
export type AskedAccount = z.infer<typeof askedAccount>;

/** What the page of a shared quiz is made with: enough to show before the student starts. */
export const quizPageData = z.object({
  kind: z.literal("quiz"),
  title: z.string(),
  description: z.string(),
  by: z.string(),
  /** The class it is for, or null. */
  class: z.string().nullable(),
  questions: z.number().int(),
  exercises: z.number().int(),
  reveal: quizReveal,
  open: z.boolean(),
  opens: z.string().nullable(),
  due: z.string().nullable(),
  /** Where the page sends answers and finds pictures. Ends in a slash. */
  base: z.string(),
  /** What a student account needs here, or null when anyone answers. */
  account: askedAccount.nullable(),
  report: z.string(),
  /** Primer's address that makes cards of what was missed, for the try's id at its end. */
  keep: z.string(),
});
export type QuizPageData = z.infer<typeof quizPageData>;

/** What a course's page is made with. */
export const classPageData = z.object({
  kind: z.literal("class"),
  name: z.string(),
  by: z.string(),
  work: z.array(
    z.object({
      kind: workKind,
      title: z.string(),
      url: z.string(),
      questions: z.number().int(),
      points: z.number().int(),
      opens: z.string().nullable(),
      due: z.string().nullable(),
    }),
  ),
  /** The course's site made in Cursive, once it is published. */
  site: z.object({ title: z.string(), url: z.string() }).nullable(),
  /** Signing in to the course, or null when nothing in it asks for a student account. */
  account: askedAccount
    .pick({ place: true, student: true, results: true, signIn: true })
    .nullable(),
  report: z.string(),
});
export type ClassPageData = z.infer<typeof classPageData>;

const askedBase = {
  id: z.string(),
  prompt: z.string(),
  picture: quizPicture.nullable(),
  /** Empty for none. */
  hint: z.string(),
};

/** A question without its answer. Choices, items and right sides come in the order to show them. */
export const askedQuestion = z.discriminatedUnion("kind", [
  z.object({
    ...askedBase,
    kind: z.literal("choice"),
    choices: z.array(z.string()),
    /** More than one choice is right. */
    multiple: z.boolean(),
  }),
  z.object({ ...askedBase, kind: z.literal("short") }),
  z.object({
    ...askedBase,
    kind: z.literal("blanks"),
    /** The text around the gaps: one more part than there are gaps. */
    parts: z.array(z.string()),
  }),
  z.object({ ...askedBase, kind: z.literal("number"), unit: z.string() }),
  z.object({ ...askedBase, kind: z.literal("equation") }),
  z.object({ ...askedBase, kind: z.literal("order"), items: z.array(z.string()) }),
  z.object({
    ...askedBase,
    kind: z.literal("match"),
    left: z.array(z.string()),
    right: z.array(z.string()),
  }),
  z.object({ ...askedBase, ...askedWorkedFields.automaton }),
  z.object({ ...askedBase, ...askedWorkedFields.language }),
  z.object({ ...askedBase, ...askedWorkedFields.table }),
  z.object({ ...askedBase, ...askedWorkedFields.proof }),
  z.object({ ...askedBase, ...askedWorkedFields.counterexample }),
  z.object({ ...askedBase, ...askedWorkedFields.symbols }),
  z.object({ ...askedBase, ...askedWorkedFields.reading }),
  z.object({ ...askedBase, ...askedWorkedFields.chart }),
  z.object({ ...askedBase, ...askedWorkedFields.test }),
  z.object({ ...askedBase, ...askedWorkedFields.solution }),
  z.object({ ...askedBase, ...askedWorkedFields.diagram }),
  z.object({ ...askedBase, ...askedWorkedFields.molecule }),
  z.object({ ...askedBase, ...askedWorkedFields.stereo }),
  z.object({ ...askedBase, ...askedWorkedFields.mechanism }),
]);
export type AskedQuestion = z.infer<typeof askedQuestion>;

export const askedExercise = z.object({
  id: z.string(),
  kind: z.literal("exercise"),
  title: z.string(),
  text: z.string(),
  picture: quizPicture.nullable(),
  parts: z.array(askedQuestion),
});
export type AskedExercise = z.infer<typeof askedExercise>;

export const askedItem = z.union([askedQuestion, askedExercise]);
export type AskedItem = z.infer<typeof askedItem>;

const place = z.number().int().min(0).max(9);

/** A student's answer in the shape of its question; places count in the order shown. */
export const askedAnswer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("choice"), picked: z.array(place).max(8) }),
  z.object({ kind: z.literal("short"), text: words(4000).trim() }),
  z.object({
    kind: z.literal("blanks"),
    /** What is written in each gap. */
    given: z.array(words(200).trim()).max(PRIMER_QUIZ_MOST_BLANKS),
  }),
  z.object({ kind: z.literal("number"), value: z.number().finite() }),
  z.object({ kind: z.literal("equation"), latex: words(600).trim() }),
  z.object({ kind: z.literal("order"), order: z.array(place).max(10) }),
  z.object({
    kind: z.literal("match"),
    /** For each left side, the place of the right side matched to it, or null. */
    matched: z.array(place.nullable()).max(10),
  }),
  ...workedAnswers,
]);
export type AskedAnswer = z.infer<typeof askedAnswer>;

/** The right answer, in the order shown. */
export const askedKey = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("choice"), picked: z.array(z.number().int()) }),
  z.object({ kind: z.literal("short"), text: z.string() }),
  z.object({
    kind: z.literal("blanks"),
    /** Every answer each gap takes, the teacher's first one first. */
    answers: z.array(z.array(z.string())),
  }),
  z.object({
    kind: z.literal("number"),
    value: z.number(),
    unit: z.string(),
    tolerance: z.number(),
  }),
  z.object({ kind: z.literal("equation"), latex: z.string() }),
  z.object({ kind: z.literal("order"), order: z.array(z.number().int()) }),
  z.object({ kind: z.literal("match"), matched: z.array(z.number().int()) }),
  ...workedKeys,
]);
export type AskedKey = z.infer<typeof askedKey>;

/** How an answer was marked, with the right answer. */
export const askedResult = z.object({
  /** Null while the student still has to compare their answer with the right one. */
  verdict: z.enum(["right", "partly", "wrong"]).nullable(),
  /**
   * The student marks this one: a short answer, or an equation that code can't compare. They
   * tick `points`, or say whether it matches when there are none.
   */
  self: z.boolean(),
  points: z.array(z.string()),
  /** What the student ticked, or null before that. */
  met: z.array(z.boolean()).nullable(),
  /** For blanks, whether each gap is right. */
  gaps: z.array(z.boolean()),
  /** The teacher's notes on the choices the student picked. */
  notes: z.array(z.object({ choice: z.number().int(), note: z.string() })),
  solution: z.string(),
  key: askedKey,
  /** For an answer the engines checked: what they found. */
  found: workedFound.nullable().default(null),
});
export type AskedResult = z.infer<typeof askedResult>;

// The page posts these to its own address, <SITES_URL>/@<username>/<slug>/_quiz/….

/** POST attempts: start a quiz. */
export const quizAttemptRequest = z.object({
  /** The try before this one: only a first try counts in the totals. */
  after: z.string().max(40).nullable().default(null),
});
export type QuizAttemptRequest = z.input<typeof quizAttemptRequest>;

/** A try at a quiz. Its id is all it takes to go on with it. */
export const quizAttempt = z.object({
  id: z.string(),
  quiz: z.object({
    id: z.string(),
    title: z.string(),
    description: z.string(),
    /** The teacher's name. */
    by: z.string(),
  }),
  version: z.number().int().positive(),
  reveal: quizReveal,
  /** ISO 8601. */
  due: z.string().nullable(),
  items: z.array(askedItem),
  /** The answers so far; `result` is null until the right answers show. */
  answers: z.array(
    z.object({ id: z.string(), answer: askedAnswer, result: askedResult.nullable() }),
  ),
  finished: z.boolean(),
});
export type QuizAttempt = z.infer<typeof quizAttempt>;

/** PUT attempts/:id/answers/:question */
export const askedAnswerRequest = z.object({ answer: askedAnswer });
export type AskedAnswerRequest = z.input<typeof askedAnswerRequest>;

export const askedAnswerResponse = z.object({ result: askedResult.nullable() });
export type AskedAnswerResponse = z.infer<typeof askedAnswerResponse>;

/** PUT attempts/:id/answers/:question/met: how the student marked their own. */
export const askedMetRequest = z.object({ met: z.array(z.boolean()).min(1).max(10) });
export type AskedMetRequest = z.infer<typeof askedMetRequest>;

/** POST /api/primer/questions/check: what the engines make of a question a teacher is writing. */
export const questionCheckRequest = z.object({
  question: teacherQuestion,
  /** The parts before it in the same exercise, which it can follow. */
  before: z.array(teacherQuestion).max(20).default([]),
});
export type QuestionCheckRequest = z.input<typeof questionCheckRequest>;

export const questionCheckResponse = z.object({
  problem: quizProblem.nullable(),
  /** A right answer, when the question works. */
  key: askedKey.nullable(),
  /** Up to three versions as students get them. */
  versions: z.array(z.object({ prompt: z.string(), key: askedKey })),
  /** What is with each line of the teacher's own way to solve it. */
  way: solutionEvidence.nullable(),
});
export type QuestionCheckResponse = z.infer<typeof questionCheckResponse>;

/** POST /api/primer/questions/numbers: a worked solution's formula with other numbers. */
export const ownNumbersRequest = z.object({
  from: solutionFields.from,
  goal: solutionFields.goal,
  name: solutionFields.name,
  /** The formula of an earlier part that it uses. */
  known: z.array(words(SOLUTION_MOST.latex)).max(4).default([]),
});
export type OwnNumbersRequest = z.input<typeof ownNumbersRequest>;
export const ownNumbersResponse = z.object({ to: z.array(z.string()) });
export type OwnNumbersResponse = z.infer<typeof ownNumbersResponse>;

/** GET /api/primer/quizzes/:id/preview: the draft as students would see it. */
export const quizPreviewResponse = z.object({ items: z.array(askedItem) });
export type QuizPreviewResponse = z.infer<typeof quizPreviewResponse>;

/** POST /api/primer/quizzes/:id/preview: mark an answer to the draft; nothing is kept. */
export const quizPreviewRequest = z.object({
  id: itemId,
  answer: askedAnswer,
  /** The answer to the part this one follows, if it follows one. */
  earlier: askedAnswer.nullable().default(null),
});
export type QuizPreviewRequest = z.input<typeof quizPreviewRequest>;

// ---------- Totals ----------

/**
 * How students did on a question: first tries only, and only answers to the question as it is
 * now. A new hint or solution keeps them; another question or right answer starts again.
 */
export const quizQuestionTotals = z.object({
  id: z.string(),
  answered: z.number().int().nonnegative(),
  /** Null until PRIMER_QUIZ_TOTALS_FROM students answered, or one with a student account. */
  totals: z
    .object({
      right: z.number().int().nonnegative(),
      partly: z.number().int().nonnegative(),
      wrong: z.number().int().nonnegative(),
      /** For a choice question, how many picked each choice, in the teacher's order. */
      picks: z.array(z.number().int().nonnegative()),
      /** For a short answer, how many missed each marking point. */
      missed: z.array(z.number().int().nonnegative()),
      /**
       * The answer most students who weren't right gave, in the teacher's order, when at least
       * two gave it. Never for a short answer: what students write themselves isn't shown.
       */
      common: z
        .object({ answer: askedAnswer, count: z.number().int().positive() })
        .nullable(),
    })
    .nullable(),
});
export type QuizQuestionTotals = z.infer<typeof quizQuestionTotals>;

/** GET /api/primer/quizzes/:id/totals?share=: over every student, or those of one share. */
export const quizTotalsResponse = z.object({
  /** Students who answered something, and those of them who finished, over every version. */
  started: z.number().int().nonnegative(),
  finished: z.number().int().nonnegative(),
  /** The published questions, which the numbers are about: the draft may have moved on. */
  content: teacherQuizContent,
  questions: z.array(quizQuestionTotals),
});
export type QuizTotalsResponse = z.infer<typeof quizTotalsResponse>;
