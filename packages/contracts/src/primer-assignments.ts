// Assignments a teacher gives a class in Primer: what to do, files with it, and the criteria it is
// graded on. Students hand in text or a file by a date, with a student account. The teacher gives
// every point; no AI takes part. A student sees points and feedback once the work is given back.
//
// The teacher works on a draft and publishes versions, and shares an assignment as a quiz is
// shared (quizShare). An assignment's id goes where the routes for sharing name a quiz.
//
// Text is plain text with maths between $…$, never HTML.

import { z } from "zod";
import { classStudent } from "./primer-classes.js";
import { askedAccount, quizShare } from "./primer-quizzes.js";
import { itemId, words, workTitle } from "./primer-text.js";
import { studentPlace } from "./students.js";

const count = z.number().int().nonnegative();

/** The most assignments one person keeps. */
export const PRIMER_ASSIGNMENT_MOST = 500;
/** The most files that come with an assignment. */
export const ASSIGNMENT_MOST_FILES = 10;
/** The most bytes a file has, the teacher's or a student's. */
export const ASSIGNMENT_FILE_BYTES = 10 * 1024 * 1024;
/** The most characters a student hands in. */
export const ASSIGNMENT_MOST_CHARACTERS = 50_000;
export const ASSIGNMENT_MOST_CRITERIA = 20;
/** The most points one criterion gives. */
export const CRITERION_MOST_POINTS = 100;

/** A file that was uploaded for an assignment. */
export const assignmentFile = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  name: words(200).min(1),
  size: count,
});
export type AssignmentFile = z.infer<typeof assignmentFile>;

/** Where the teacher gets a file: their own, or one a student handed in. */
export const assignmentFilePath = (id: string) => `/api/primer/files/${id}`;

export const assignmentCriterion = z.object({
  /** Made by the app and kept for as long as the criterion is: points follow it. */
  id: itemId,
  text: words(300).default(""),
  points: z.number().int().min(0).max(CRITERION_MOST_POINTS).default(1),
});
export type AssignmentCriterion = z.infer<typeof assignmentCriterion>;

/** A draft may be unfinished: assignmentProblems says what is missing. */
export const assignmentContent = z
  .object({
    /** What to do. */
    text: words(20_000).default(""),
    files: z.array(assignmentFile).max(ASSIGNMENT_MOST_FILES).default([]),
    criteria: z.array(assignmentCriterion).max(ASSIGNMENT_MOST_CRITERIA).default([]),
    /** How students hand in: text they write on the page, a file, or both. */
    byText: z.boolean().default(true),
    byFile: z.boolean().default(true),
    /** Whether work is taken after the due date. It is marked as late. */
    late: z.boolean().default(true),
  })
  .superRefine((given, ctx) => {
    const ids = given.criteria.map((one) => one.id);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: "custom", message: "Two criteria have the same id." });
  });
export type AssignmentContent = z.infer<typeof assignmentContent>;

/** What an assignment is graded out of. */
export const pointsOf = (criteria: Array<Pick<AssignmentCriterion, "points">>) =>
  criteria.reduce((sum, one) => sum + one.points, 0);

/** Why an assignment can't be given to a class yet. */
export const assignmentProblem = z.enum([
  "no_text",
  /** Neither text nor a file can be handed in. */
  "no_way",
  "no_criteria",
  /** A criterion without its text, or without points. */
  "empty_criterion",
  "no_points",
]);
export type AssignmentProblem = z.infer<typeof assignmentProblem>;

/** Everything to finish first; `id` is null for the assignment itself. */
export function assignmentProblems(
  content: AssignmentContent,
): Array<{ id: string | null; problem: AssignmentProblem }> {
  const found: Array<{ id: string | null; problem: AssignmentProblem }> = [];
  if (!content.text.trim()) found.push({ id: null, problem: "no_text" });
  if (!content.byText && !content.byFile) found.push({ id: null, problem: "no_way" });
  if (!content.criteria.length) found.push({ id: null, problem: "no_criteria" });
  for (const { id, text, points } of content.criteria)
    if (!text.trim()) found.push({ id, problem: "empty_criterion" });
    else if (points === 0) found.push({ id, problem: "no_points" });
  return found;
}

/** An assignment in the teacher's list. */
export const assignmentSummary = z.object({
  id: z.string(),
  title: z.string(),
  points: count,
  /** The newest published version; 0 before the first. */
  version: count,
  /** The draft has changes that aren't published. */
  changed: z.boolean(),
  /** Whether a class can hand it in. */
  shared: z.boolean(),
  /** Students who handed it in, over every class, and how many of them wait for a grade. */
  handedIn: count,
  toGrade: count,
  /** ISO 8601 */
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AssignmentSummary = z.infer<typeof assignmentSummary>;

/** GET /api/primer/assignments */
export const assignmentsResponse = z.object({
  assignments: z.array(assignmentSummary),
});
export type AssignmentsResponse = z.infer<typeof assignmentsResponse>;

/** An assignment as its teacher edits it. */
export const assignment = assignmentSummary.extend({
  /** Goes up with every change. */
  revision: z.number().int().positive(),
  content: assignmentContent,
});
export type Assignment = z.infer<typeof assignment>;

const NEW: z.input<typeof assignmentContent> = {};

/** POST /api/primer/assignments */
export const assignmentRequest = z.object({
  title: workTitle,
  content: assignmentContent.default(assignmentContent.parse(NEW)),
});
export type AssignmentRequest = z.input<typeof assignmentRequest>;

/** PATCH /api/primer/assignments/:id, with the revision it changes. */
export const assignmentChange = z.object({
  revision: z.number().int().positive(),
  title: workTitle.optional(),
  content: assignmentContent.optional(),
});
export type AssignmentChange = z.infer<typeof assignmentChange>;

// POST /api/primer/assignments/:id/publish takes a teacherQuizPublish.
// POST /api/primer/assignments/:id/files?name=, with the file as the body, answers with an
// assignmentFile; GET /api/primer/files/:id sends it to the teacher, a student's work too.

// ---------- What the student sees ----------

/** How work was graded, as its student sees it once it is given back. */
export const gradedWork = z.object({
  /** ISO 8601 */
  at: z.string(),
  score: count,
  of: count,
  criteria: z.array(z.object({ text: z.string(), given: count, of: count })),
  feedback: z.string(),
});
export type GradedWork = z.infer<typeof gradedWork>;

/** What a student handed in. */
export const handedIn = z.object({
  text: z.string(),
  file: assignmentFile.nullable(),
  /** ISO 8601 */
  at: z.string(),
  /** After the due date. */
  late: z.boolean(),
  /** Null until the teacher gives it back. From then on it can't be handed in again. */
  graded: gradedWork.nullable(),
});
export type HandedIn = z.infer<typeof handedIn>;

/** What the page of an assignment is made with. */
export const assignmentPageData = z.object({
  kind: z.literal("assignment"),
  title: z.string(),
  by: z.string(),
  class: z.string(),
  points: count,
  open: z.boolean(),
  opens: z.string().nullable(),
  due: z.string().nullable(),
  /** What to do, or null before it opens and once it is closed. */
  task: z
    .object({
      text: z.string(),
      files: z.array(assignmentFile.extend({ url: z.string() })),
      criteria: z.array(z.object({ text: z.string(), points: count })),
      byText: z.boolean(),
      byFile: z.boolean(),
      late: z.boolean(),
    })
    .nullable(),
  account: askedAccount,
  report: z.string(),
});
export type AssignmentPageData = z.infer<typeof assignmentPageData>;

// The page asks these of the student's own routes, <SITES_URL>/_student/….

/** GET work?assignment=: what the student handed in. 401 "signed_out". */
export const studentWorkResponse = z.object({
  /** Whether they are in its class. */
  joined: z.boolean(),
  work: handedIn.nullable(),
});
export type StudentWorkResponse = z.infer<typeof studentWorkResponse>;

/** POST work/start: puts the student in the class, before they write anything. */
export const startWorkRequest = z.object({ assignment: studentPlace });

// PUT work/file?assignment=&name=, with the file as the body, answers with an assignmentFile. It
// is handed in with the work; GET files/:id sends a student their own.

/** POST work: hands it in, in place of what was handed in before. Answers with a handedIn. */
export const handInRequest = z.object({
  assignment: studentPlace,
  text: words(ASSIGNMENT_MOST_CHARACTERS).default(""),
  /** A file they uploaded for it, or the one handed in before. */
  file: assignmentFile.shape.id.nullable().default(null),
});
export type HandInRequest = z.input<typeof handInRequest>;

// ---------- Grading ----------

/** GET /api/primer/to-grade: what the teacher's classes handed in, by assignment and class. */
export const toGradeResponse = z.object({
  /** Everything that waits for a grade. */
  total: count,
  work: z.array(
    z.object({
      share: quizShare,
      title: z.string(),
      points: count,
      toGrade: count,
      /** ISO 8601: when the one that waits longest was handed in. */
      oldest: z.string().nullable(),
    }),
  ),
});
export type ToGradeResponse = z.infer<typeof toGradeResponse>;

/** How far the teacher is with one student's work. */
export const workState = z.object({
  /** ISO 8601 */
  at: z.string(),
  late: z.boolean(),
  /** The points so far, and what they are out of. */
  score: count,
  of: count,
  /** ISO 8601, or null while it waits for a grade. */
  givenBack: z.string().nullable(),
});
export type WorkState = z.infer<typeof workState>;

/** GET /api/primer/quiz-shares/:id/work: everyone in the class, with what they handed in. */
export const classWorkResponse = z.object({
  share: quizShare,
  title: z.string(),
  /** The criteria as they are now, for the columns of a download. */
  criteria: z.array(assignmentCriterion),
  students: z.array(
    z.object({
      student: classStudent,
      work: workState
        .extend({
          points: z.record(z.string(), count),
          feedback: z.string(),
        })
        .nullable(),
    }),
  ),
});
export type ClassWorkResponse = z.infer<typeof classWorkResponse>;

/** GET /api/primer/quiz-shares/:id/work/:student: one student's work, to grade. */
export const gradingWork = z.object({
  student: classStudent,
  text: z.string(),
  file: assignmentFile.nullable(),
  state: workState,
  /** What it is graded on: for work that was given back, the criteria it was graded on. */
  criteria: z.array(assignmentCriterion),
  /** The points given so far, by criterion. */
  points: z.record(z.string(), count),
  feedback: z.string(),
  /** It was handed in again after the teacher started grading. */
  replaced: z.boolean(),
});
export type GradingWork = z.infer<typeof gradingWork>;

/** PUT /api/primer/quiz-shares/:id/work/:student. Answers with the gradingWork. */
export const gradeWorkRequest = z.object({
  /** When the work that was graded was handed in. 409 "handed_in_again" when there is a newer one. */
  at: z.iso.datetime({ offset: true }),
  points: z.record(itemId, count),
  feedback: words(10_000).default(""),
  /** Show it to the student. Work that was given back stays so. */
  giveBack: z.boolean().default(false),
});
export type GradeWorkRequest = z.input<typeof gradeWorkRequest>;
