// Student accounts: who a student is to their teachers. A name, a university email and, when a
// teacher asks for it, a student number. There is no password: a code by email signs in. It works
// without a Scholarkit account and can be linked to one.
//
// The routes under <SITES_URL>/_student/ are for the pages students open on the sites host and go
// by a cookie of their own. Those under /api/students are for a Scholarkit account.

import { z } from "zod";
import { courseSpan } from "./course-span.js";
import type { AssignmentPageData } from "./primer-assignments.js";
import { quizReveal, type ClassPageData, type QuizPageData } from "./primer-quizzes.js";
import { siteAddress, sitePagePath } from "./site-address.js";

const plain = (most: number) =>
  z
    .string()
    .trim()
    .max(most)
    // eslint-disable-next-line no-control-regex
    .refine((text) => !/\p{Surrogate}|[\u0000-\u001f\u007f]/u.test(text));

export const studentEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Type your whole email address."));
export const studentName = plain(120).min(1);
/** Universities write these with letters, points and dashes too. Empty is none. */
export const studentNumber = plain(40);
export const studentCode = z.string().regex(/^\d{6}$/);

export const STUDENT_CODE_MINUTES = 10;

export const studentAccount = z.object({
  id: z.string(),
  email: z.string(),
  /** Empty until the student gives it. */
  name: z.string(),
  number: z.string().nullable(),
  /** Whether the code from the email was entered. */
  confirmed: z.boolean(),
});
export type StudentAccount = z.infer<typeof studentAccount>;

/** A shared quiz, assignment or class by its owner and name on the sites host: "@sam/regression-assumptions". */
export const studentPlace = z.string().regex(/^@[a-z0-9-]{1,40}\/[a-z0-9-]{1,80}$/);

/**
 * POST _student/sign-in: sends a code to the address and signs this browser in, unconfirmed. Its
 * answer is the same whether or not the address has a student account.
 */
export const studentSignInRequest = z.object({
  email: studentEmail,
  name: studentName.nullable().default(null),
  number: studentNumber.nullable().default(null),
  /** The quiz or assignment it is for: an address its teacher doesn't let in is refused right away. */
  quiz: studentPlace.nullable().default(null),
});
export type StudentSignInRequest = z.input<typeof studentSignInRequest>;

/** `codeSent` is false when the address had its codes for this hour. */
export const studentSignInResponse = z.object({
  student: studentAccount,
  codeSent: z.boolean(),
});
export type StudentSignInResponse = z.infer<typeof studentSignInResponse>;

/** POST _student/confirm */
export const studentConfirmRequest = z.object({ code: studentCode });

/** GET _student/me?quiz=: who this browser is signed in as, and their last try at the quiz. */
export const studentMeResponse = z.object({
  student: studentAccount.nullable(),
  attempt: z.string().nullable(),
});
export type StudentMeResponse = z.infer<typeof studentMeResponse>;

/** PATCH _student/me and PATCH /api/students/:id */
export const studentChange = z.object({
  name: studentName.optional(),
  number: studentNumber.nullable().optional(),
});
export type StudentChange = z.infer<typeof studentChange>;

/** POST _student/attempts: starts a quiz that asks for a student account. */
export const studentAttemptRequest = z.object({ quiz: studentPlace });

const workBase = {
  id: z.string(),
  title: z.string(),
  /** Its page on the sites host, and the same as a studentPlace. */
  url: z.string(),
  place: studentPlace,
  /** Whether it can be started now or, with `opens`, later. */
  open: z.boolean(),
  opens: z.string().nullable(),
  due: z.string().nullable(),
};

/** What a student did with a quiz their class was given. */
export const studentQuizWork = z.object({
  ...workBase,
  kind: z.literal("quiz"),
  questions: z.number().int().nonnegative(),
  reveal: quizReveal,
  /** Answered without an account: nobody can say how it went. */
  anonymous: z.boolean(),
  /** Tries that were finished. */
  tries: z.number().int().nonnegative(),
  /** Whether a try was started and not finished. */
  going: z.boolean(),
  /** The best try whose right answers show; null while there is none. */
  best: z
    .object({
      right: z.number().int().nonnegative(),
      of: z.number().int().nonnegative(),
    })
    .nullable(),
  /** ISO 8601: when the last try was finished, or started. */
  last: z.string().nullable(),
});
export type StudentQuizWork = z.infer<typeof studentQuizWork>;

/** What a student did with an assignment (primer-assignments.ts). */
export const studentAssignmentWork = z.object({
  ...workBase,
  kind: z.literal("assignment"),
  points: z.number().int().nonnegative(),
  /** Whether it is taken after the due date. */
  late: z.boolean(),
  /** ISO 8601, or null before they handed it in. */
  handedIn: z.string().nullable(),
  /** The grade, once the teacher gave it back. */
  graded: z
    .object({
      score: z.number().int().nonnegative(),
      of: z.number().int().nonnegative(),
      /** Whether there is feedback to read. */
      feedback: z.boolean(),
    })
    .nullable(),
});
export type StudentAssignmentWork = z.infer<typeof studentAssignmentWork>;

/** What a student did with one thing a teacher gave their class. */
export const studentWork = z.discriminatedUnion("kind", [
  studentQuizWork,
  studentAssignmentWork,
]);
export type StudentWork = z.infer<typeof studentWork>;

/** A tutorial made in Cursive that the student signed in to, and how it went. */
export const studentTutorial = z.object({
  id: z.string(),
  title: z.string(),
  /** The author's name. */
  by: z.string(),
  url: z.string(),
  pagesDone: z.number().int().nonnegative(),
  pages: z.number().int().nonnegative(),
  /** From quizzes answered correctly and from graded assignments, of what the site has now. */
  points: z.number().int().nonnegative(),
  of: z.number().int().nonnegative(),
  /** What the student handed in, the oldest first. */
  work: z.array(
    z.object({
      title: z.string(),
      /** The lesson it is on. */
      url: z.string(),
      handedIn: z.string(),
      /** The author's grade, or null while there is none. */
      points: z.number().int().nonnegative().nullable(),
      /** What it can give; null when the site no longer has the assignment. */
      of: z.number().int().nonnegative().nullable(),
    }),
  ),
  /** Its assignments the student hasn't handed in. */
  todo: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      points: z.number().int().nonnegative(),
      /** YYYY-MM-DD, or null without a due date. */
      due: z.string().nullable(),
    }),
  ),
});
export type StudentTutorial = z.infer<typeof studentTutorial>;

/** A course (primer-quizzes.ts has it as a class) as its student sees it. */
export const studentClass = z.object({
  id: z.string(),
  name: z.string(),
  /** The teacher's name. */
  by: z.string(),
  /** Its page on the sites host, and the same as a studentPlace. */
  url: z.string(),
  place: studentPlace,
  /** When it runs, from the teacher's study plan; null without one. */
  span: courseSpan.nullable(),
  /** The teacher's template with this course, to add to a study plan of one's own. */
  plan: z.object({ name: z.string(), url: z.string() }).nullable(),
  /** The course's site, and how it goes there; null without one, or before it is published. */
  site: studentTutorial.nullable(),
  work: z.array(studentWork),
});
export type StudentClass = z.infer<typeof studentClass>;

/** GET _student/results: every class the student is in. 403 "not_confirmed" before the code. */
export const studentResultsResponse = z.object({
  student: studentAccount,
  /** Whether it is linked to a Scholarkit account. */
  linked: z.boolean(),
  classes: z.array(studentClass),
  /** Those that aren't the site of one of these classes. */
  tutorials: z.array(studentTutorial),
});
export type StudentResultsResponse = z.infer<typeof studentResultsResponse>;

/** A tutorial to sign in to, and the page of it to go back to. */
export const studentTutorialPlace = z.object({
  site: siteAddress,
  returnPath: sitePagePath.default(""),
});
export type StudentTutorialPlace = z.infer<typeof studentTutorialPlace>;
/** The page of a site that an address on the sites host is, to sign in there. */
export function sitePlace(url: string): StudentTutorialPlace | null {
  if (!URL.canParse(url)) return null;
  const found = /^\/@([^/]+)\/([^/]+)(?:\/(.*?))?\/?$/.exec(new URL(url).pathname);
  if (!found) return null;
  const [, username, slug, rest = ""] = found;
  const site = siteAddress.safeParse(`${username}/${slug}`);
  if (!site.success) return null;
  return {
    site: site.data,
    returnPath: rest.split("/").map(decodeURIComponent).join("/"),
  };
}
/**
 * POST _student/tutorial, with a studentTutorialPlace: signs the student in to a tutorial. The
 * address is the page they came from, with a token for that site in the fragment. 403
 * "learner_accounts_unavailable" when the author's plan has no learners.
 */
export const studentTutorialResponse = z.object({ redirectTo: z.string() });
export type StudentTutorialResponse = z.infer<typeof studentTutorialResponse>;

/**
 * POST _student/course, with { course: studentPlace }: joins the course at that address. 403
 * "not_on_list" when it is only for the people on its list.
 */
export const studentCourseRequest = z.object({ course: studentPlace });

/** POST _student/session: takes over a sign-in made on the Scholarkit account. */
export const studentHandoffRequest = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
});
/** POST _student/link: where the browser goes on to link this student account. */
export const studentLinkResponse = z.object({ url: z.string() });
export type StudentLinkResponse = z.infer<typeof studentLinkResponse>;

/** GET /api/students: the student accounts linked to a Scholarkit account, with their results. */
export const linkedStudentsResponse = z.object({
  /** Whether this server has student accounts. */
  available: z.boolean(),
  students: z.array(
    z.object({
      student: studentAccount,
      classes: z.array(studentClass),
      tutorials: z.array(studentTutorial),
    }),
  ),
  /**
   * The Scholarkit account's own address, when a teacher has it in a course and it isn't among
   * `students` yet: POST /api/students/own adds it without a code.
   */
  offer: z.object({ email: z.string() }).nullable(),
});
export type LinkedStudentsResponse = z.infer<typeof linkedStudentsResponse>;

/**
 * POST /api/students/own: the student account of the Scholarkit account's own address, made when
 * there is none. That address was confirmed already, so there is no code.
 */

/** POST /api/students: sends a code to add a student account; its answer goes with the code. */
export const addStudentRequest = z.object({
  email: studentEmail,
  name: studentName,
  number: studentNumber.nullable().default(null),
});
export const addStudentResponse = z.object({ token: z.string() });
/** POST /api/students/confirm */
export const confirmStudentRequest = z.object({
  token: z.string().max(100),
  code: studentCode,
});
/** POST /api/students/link, and /link/preview to show what would be linked. */
export const linkStudentRequest = z.object({ token: z.string().max(100) });
export const linkPreviewResponse = z.object({
  student: studentAccount,
  /** Whether another Scholarkit account has it now, which then loses it. */
  elsewhere: z.boolean(),
});
export type LinkPreviewResponse = z.infer<typeof linkPreviewResponse>;

/** POST /api/students/authorize: signs in on the sites host as a linked student account. */
export const studentAuthorizeRequest = z.object({
  student: z.string().max(40),
  /** A quiz, or a tutorial; My courses without either. */
  to: studentPlace.nullable().default(null),
  tutorial: studentTutorialPlace.nullable().default(null),
});
export const studentAuthorizeResponse = z.object({ redirectTo: z.string() });

/** What the page of My courses is made with. */
export const resultsPageData = z.object({
  kind: z.literal("results"),
  /** Where the student's requests go. Ends in a slash. */
  student: z.string(),
  /** The page's own address. */
  url: z.string(),
  /** Signing in with a Scholarkit account. */
  signIn: z.string(),
});
export type ResultsPageData = z.infer<typeof resultsPageData>;

/** What the page that signs in to a tutorial is made with. */
export const tutorialPageData = z.object({
  kind: z.literal("tutorial"),
  title: z.string(),
  /** The author's name. */
  by: z.string(),
  place: studentTutorialPlace,
  /** The tutorial itself. */
  url: z.string(),
  student: z.string(),
  signIn: z.string(),
});
export type TutorialPageData = z.infer<typeof tutorialPageData>;

export type StudentPageData =
  | QuizPageData
  | AssignmentPageData
  | ClassPageData
  | ResultsPageData
  | TutorialPageData;
