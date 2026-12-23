// The students of a teacher's class: who they are, how each did, and what of a class shows in the
// study plans of students who follow its Waypoint course.
//
// Only what was answered with a student account is here. Without one nobody knows who answered,
// so there is nothing to show but totals (primer-quizzes.ts).

import { z } from "zod";
import { quizAttempt, quizTopic, workKind } from "./primer-quizzes.js";
import { studentEmail, studentName, studentNumber } from "./students.js";

const count = z.number().int().nonnegative();

/** A student as their teacher sees them. */
export const classStudent = z.object({
  /** Of the student account, or of the line on the class's list. */
  id: z.string(),
  name: z.string(),
  email: z.string(),
  number: z.string().nullable(),
  /** Whether the code from the email was entered: before that, anyone can have typed the address. */
  confirmed: z.boolean(),
  /** The teacher put them on the list, and they haven't joined yet. */
  listed: z.boolean(),
});
export type ClassStudent = z.infer<typeof classStudent>;

/** How a student did on a quiz: over every try, whether or not they see the right answers yet. */
export const studentDid = z.object({
  /** Tries that were finished. */
  tries: count,
  /** Whether a try was started and not finished. */
  going: z.boolean(),
  /** The finished try with the most right, or null while none is finished. */
  best: z.object({ right: count, of: count }).nullable(),
  /** ISO 8601: when the last try was finished or started. */
  last: z.string().nullable(),
});
export type StudentDid = z.infer<typeof studentDid>;

/** GET /api/primer/quizzes/:id/students?share=: every student it was given to by name. */
export const quizStudentsResponse = z.object({
  /** The questions as they are now, in order, for the columns of a download. */
  questions: z.array(z.string()),
  students: z.array(
    z.object({
      student: classStudent,
      /** The share it is about: a student in two classes is there twice. */
      share: z.string(),
      did: studentDid,
      /** How each question of the best try was marked; a question left open isn't there. */
      marks: z.record(z.string(), z.enum(["right", "partly", "wrong"])),
    }),
  ),
});
export type QuizStudentsResponse = z.infer<typeof quizStudentsResponse>;

/** GET /api/primer/quiz-shares/:id/students/:student?try=: a student's answers in one try. */
export const studentAnswersResponse = z.object({
  student: classStudent,
  title: z.string(),
  /** Every try, the first first. */
  tries: z.array(
    z.object({
      right: count,
      of: count,
      startedAt: z.string(),
      finishedAt: z.string().nullable(),
    }),
  ),
  /** The place in `tries` of the one that is shown: the best one unless another is asked. */
  shown: count,
  /** The try with every answer marked. Its id is empty: only its student can go on with it. */
  attempt: quizAttempt,
});
export type StudentAnswersResponse = z.infer<typeof studentAnswersResponse>;

/** How a student did on an assignment. */
export const studentHandedIn = z.object({
  /** ISO 8601 */
  at: z.string(),
  late: z.boolean(),
  /** The points, once the work is given back. */
  graded: z.object({ score: count, of: count }).nullable(),
});
export type StudentHandedIn = z.infer<typeof studentHandedIn>;

/** GET /api/primer/classes/:id/students: everyone in a class, and how their work went. */
export const classStudentsResponse = z.object({
  /** The most the plan has room for; null for no limit. */
  most: z.number().int().nullable(),
  /** What they do with a student account: quizzes and assignments. */
  work: z.array(
    z.object({
      share: z.string(),
      kind: workKind,
      quiz: z.string(),
      title: z.string(),
    }),
  ),
  students: z.array(
    z.object({
      student: classStudent,
      /** ISO 8601: when they joined, or were put on the list. */
      since: z.string(),
      /** By share; a quiz they didn't start isn't there. */
      did: z.record(z.string(), studentDid),
      /** By share; an assignment they didn't hand in isn't there. */
      handedIn: z.record(z.string(), studentHandedIn),
    }),
  ),
});
export type ClassStudentsResponse = z.infer<typeof classStudentsResponse>;

/** POST /api/primer/classes/:id/students: puts students on the list. No email is sent. */
export const listStudentsRequest = z.object({
  students: z
    .array(
      z.object({
        name: studentName,
        email: studentEmail,
        number: studentNumber.nullable().default(null),
      }),
    )
    .min(1)
    .max(2000),
});
export type ListStudentsRequest = z.input<typeof listStudentsRequest>;

// DELETE /api/primer/classes/:id/students/:student takes a student out of the class, together
// with what they answered there.

/**
 * GET /api/primer/course-work?template=@sam/statistics&course=: what classes that follow a
 * template's course were given, for someone who has that course in their own study plan. With a
 * linked student account in one of the classes, only theirs, and how it went.
 */
export const courseWorkQuery = z.object({
  template: z.string().regex(/^@[a-z0-9-]{1,40}\/[a-z0-9-]{1,80}$/),
  /** The course's file in the template. */
  course: z.string().min(1).max(400),
});
export type CourseWorkQuery = z.infer<typeof courseWorkQuery>;

export const courseWork = z.object({
  /** The share's id: it stays when the title or a date changes. */
  id: z.string(),
  kind: workKind,
  title: z.string(),
  /** The teacher's name. */
  by: z.string(),
  class: z.string(),
  url: z.string(),
  /** A quiz's questions, or an assignment's points. */
  questions: count,
  points: count,
  topic: quizTopic.nullable(),
  /** ISO 8601. */
  opens: z.string().nullable(),
  due: z.string().nullable(),
  /**
   * Finished tries, and the best and the last whose right answers show; null for none. For an
   * assignment, 1 once it is handed in, and the points once it is given back.
   */
  tries: count,
  /** ISO 8601: when an assignment was handed in; null before that, and for a quiz. */
  handedIn: z.string().nullable(),
  best: z.object({ right: count, of: count }).nullable(),
  last: z.object({ right: count, of: count, at: z.string() }).nullable(),
});
export type CourseWork = z.infer<typeof courseWork>;

export const courseWorkResponse = z.object({ work: z.array(courseWork) });
export type CourseWorkResponse = z.infer<typeof courseWorkResponse>;
