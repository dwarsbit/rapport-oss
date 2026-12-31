// Courses: a teacher's courses with what Primer, Cursive and Waypoint have for each, and their
// students in one list. A course is a class of Primer's (primer-quizzes.ts), which is also where
// it is made and changed: POST and PATCH /api/primer/classes. What students see of their own
// courses is in students.ts.

import { z } from "zod";
import { courseSpan } from "./course-span.js";
import { classStudent } from "./primer-classes.js";
import { classCourse, primerClass, workKind } from "./primer-quizzes.js";
import { siteAccessKind } from "./site-access.js";

const count = z.number().int().nonnegative();
/** Where work was made, and is graded. */
export const courseApp = z.enum(["primer", "cursive"]);
export type CourseApp = z.infer<typeof courseApp>;

/** A course in the list of all. */
export const courseSummary = primerClass.extend({
  /** When it runs, from its study plan; null without one. */
  span: courseSpan.nullable(),
  /** The next work that is due, and how many students are done with it. */
  next: z
    .object({
      title: z.string(),
      kind: workKind,
      /** ISO 8601 */
      due: z.string(),
      done: count,
    })
    .nullable(),
  /** The last day something of it happens: its end, or its last due date. Null when it has neither. */
  last: z.string().nullable(),
  toGrade: count,
});
export type CourseSummary = z.infer<typeof courseSummary>;

/** GET /api/courses: the teacher's courses, by name. */
export const coursesResponse = z.object({
  courses: z.array(courseSummary),
  /** Students in all of them, each once. */
  students: count,
  /** Work that waits for a grade, of courses and of sites without one. */
  toGrade: count,
  /** The most courses the plan has room for; null for no limit. */
  most: z.number().int().nullable(),
  mostStudents: z.number().int().nullable(),
  /** Whether this server has student accounts, and whether the teacher accepted what they need. */
  studentAccounts: z.enum(["ready", "agreement", "off"]),
  /** Whether the plan lets students sign in on Cursive sites. */
  learnerAccounts: z.boolean(),
  /** Whether the sign-in is also a student's: it has student accounts, or is offered one. */
  taking: z.boolean(),
});
export type CoursesResponse = z.infer<typeof coursesResponse>;

/** Something a course's students were given to do. */
export const courseTask = z.object({
  /** The share's id in Primer, or "<page>#<assignment>" on the site. */
  id: z.string(),
  app: courseApp,
  kind: workKind,
  title: z.string(),
  /** The quiz's or assignment's id in Primer; empty on a site. */
  quiz: z.string(),
  /** Its page for students. */
  url: z.string(),
  questions: count,
  points: count,
  open: z.boolean(),
  /** Answered without an account, so nobody knows who did. */
  anonymous: z.boolean(),
  opens: z.string().nullable(),
  /** ISO 8601, or a day as YYYY-MM-DD on a site. */
  due: z.string().nullable(),
  topic: z.string().nullable(),
  /** Students who finished it or handed it in. */
  done: count,
  toGrade: count,
  /** Answers that were right on the first try, in percent; null when there are too few. */
  right: z.number().int().min(0).max(100).nullable(),
});
export type CourseTask = z.infer<typeof courseTask>;

/** GET /api/courses/:id: a course with what the apps have for it. */
export const courseResponse = z.object({
  course: primerClass.extend({ span: courseSpan.nullable() }),
  /** Its study plan; null without one, or when the plan or the course in it is gone. */
  plan: z
    .object({
      title: z.string(),
      topics: count,
      /** The teacher's template with it, through which students can add it. */
      template: z.object({ name: z.string(), url: z.string() }).nullable(),
    })
    .nullable(),
  site: z
    .object({
      project: z.string(),
      title: z.string(),
      /** Null before it is published. */
      url: z.string().nullable(),
      pages: count,
      access: siteAccessKind,
    })
    .nullable(),
  /** The first due first, and those without a date last. */
  work: z.array(courseTask),
});
export type CourseResponse = z.infer<typeof courseResponse>;

/** How a student did on one task. */
export const courseResult = z.object({
  /** "going" is a quiz they started and didn't finish, "handed_in" waits for a grade. */
  state: z.enum(["going", "done", "handed_in", "graded"]),
  /** Right answers of the best try, or the points given; null while there are none. */
  score: count.nullable(),
  of: count.nullable(),
  /** ISO 8601 */
  at: z.string(),
  late: z.boolean(),
});
export type CourseResult = z.infer<typeof courseResult>;

export const courseStudents = z.object({
  id: z.string(),
  name: z.string(),
  joining: primerClass.shape.joining,
  /** What they do with a student account. */
  work: z.array(
    courseTask.pick({
      id: true,
      app: true,
      kind: true,
      title: true,
      quiz: true,
      opens: true,
      due: true,
      questions: true,
      points: true,
    }),
  ),
  /** Its site, when it is published and keeps who does what. */
  site: z
    .object({
      project: z.string(),
      title: z.string(),
      pages: count,
      /** What quizzes and assignments on it can give. */
      points: count,
    })
    .nullable(),
  students: z.array(
    z.object({
      student: classStudent,
      /** ISO 8601: when they joined, or were put on the list. */
      since: z.string(),
      /** When they last did something in the course; null for never. */
      last: z.string().nullable(),
      /** By the id of the task; what they didn't start isn't there. */
      results: z.record(z.string(), courseResult),
      site: z.object({ pagesDone: count, points: count }).nullable(),
    }),
  ),
});
export type CourseStudents = z.infer<typeof courseStudents>;

/**
 * GET /api/courses/students?course=: the students of one course, or of all the teacher's courses.
 * They are added and taken out through /api/primer/classes/:id/students.
 */
export const courseStudentsResponse = z.object({
  /** The most students a course has room for; null for no limit. */
  most: z.number().int().nullable(),
  courses: z.array(courseStudents),
});
export type CourseStudentsResponse = z.infer<typeof courseStudentsResponse>;

/** GET /api/courses/to-grade: everything that waits for a grade, the longest waiting first. */
export const coursesToGradeResponse = z.object({
  work: z.array(
    z.object({
      app: courseApp,
      id: z.string(),
      title: z.string(),
      /** The Cursive project it is on, with its site's title; null in Primer. */
      site: z.object({ project: z.string(), title: z.string() }).nullable(),
      /** Null for people who learn on a site and are in none of its courses. */
      course: z.object({ id: z.string(), name: z.string() }).nullable(),
      toGrade: count,
      /** ISO 8601: when the first that waits was handed in. */
      oldest: z.string(),
    }),
  ),
});
export type CoursesToGradeResponse = z.infer<typeof coursesToGradeResponse>;

/** GET /api/courses/links: what a course can be linked to. */
export const courseLinksResponse = z.object({
  /** Every course in the teacher's study plans, the newest year first. */
  plans: z.array(
    z.object({
      project: z.string(),
      name: z.string(),
      courses: z.array(z.object({ course: classCourse, year: z.string() })),
    }),
  ),
  /** Their own Cursive projects. */
  sites: z.array(
    z.object({ project: z.string(), title: z.string(), published: z.boolean() }),
  ),
});
export type CourseLinksResponse = z.infer<typeof courseLinksResponse>;
