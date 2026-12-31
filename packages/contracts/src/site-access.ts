// Who can view a published Cursive site: anyone with its address, anyone with its password, only
// the people on the owner's list, or only the students of a course. A setting of the project: it works at once, without publishing
// again, and can be made before the first publish.

import { z } from "zod";
import { emailDomain } from "./email-domains.js";
import { studentEmail } from "./students.js";

/**
 * "open": anyone with the address. "password": one for everyone. "list": people who sign in by
 * email. "course": the same, with the students of the courses the site is linked to as the list.
 */
export const SITE_ACCESS_KINDS = ["open", "password", "list", "course"] as const;
export const siteAccessKind = z.enum(SITE_ACCESS_KINDS);
export type SiteAccessKind = z.infer<typeof siteAccessKind>;

export const SITE_PASSWORD_LEAST = 6;
export const SITE_PASSWORD_MOST = 100;
export const sitePassword = z
  .string()
  .trim()
  .min(SITE_PASSWORD_LEAST, `Use at least ${SITE_PASSWORD_LEAST} characters`)
  .max(SITE_PASSWORD_MOST, `Use at most ${SITE_PASSWORD_MOST} characters`)
  .refine((text) => !/\p{Cc}/u.test(text), "Use letters, digits and signs");

/** The addresses and endings one site's list can have. */
export const SITE_READERS_MOST = 2000;

/** An address, or an ending that lets in everyone who has it: "@student.example.edu". */
export const siteReaderEmail = z.union([
  z
    .string()
    .trim()
    .startsWith("@")
    .transform((text) => text.slice(1))
    .pipe(emailDomain)
    .transform((domain) => `@${domain}`),
  studentEmail,
]);

export const siteReaderInfo = z.object({
  id: z.string(),
  /** An address, or an ending that starts with "@". */
  email: z.string(),
  /** As the owner wrote it; empty without one. */
  name: z.string(),
  /** When this address last signed in; null for one that hasn't, and for an ending. */
  signedInAt: z.iso.datetime().nullable(),
  /** How many people with an ending are signed in; 0 for an address. */
  signedIn: z.number().int().nonnegative(),
});
export type SiteReaderInfo = z.infer<typeof siteReaderInfo>;

/**
 * GET /api/projects/:id/site/access (any role). Only the owner gets the password and the list.
 * 404 "not_found" while the feature is hidden.
 */
export const siteAccessResponse = z.object({
  kind: siteAccessKind,
  password: z.string().nullable(),
  readers: z.array(siteReaderInfo),
  /** The owner's courses this is the site of (primer-quizzes.ts); empty for other members. */
  courses: z.array(
    z.object({ id: z.string(), name: z.string(), people: z.number().int() }),
  ),
  /** What the owner's plan can choose. A choice made on an earlier plan stays. */
  allowed: z.object({ password: z.boolean(), list: z.boolean() }),
  /**
   * Whether this server can sign readers in by email, and whether that waits for the owner to
   * accept the processor agreement.
   */
  list: z.enum(["ready", "agreement", "off"]),
});
export type SiteAccessResponse = z.infer<typeof siteAccessResponse>;

/**
 * PUT /api/projects/:id/site/access (owner). A new password signs everyone out. 403
 * "plan_required" for a choice the plan doesn't give, 403 "no_agreement" for a list without a
 * processor agreement. Answers as GET.
 *
 * With "course" the site becomes that of these courses, and only people on their lists can join
 * them from then on: a course anyone can join would leave the site open.
 */
export const siteAccessRequest = z.object({
  kind: siteAccessKind,
  /** Left out, the site keeps the password it had. */
  password: sitePassword.optional(),
  /** With "course": whose site it is. Left out, it stays the site of the courses it has. */
  courses: z.array(z.string().min(1).max(40)).min(1).max(50).optional(),
});
export type SiteAccessRequest = z.infer<typeof siteAccessRequest>;

/**
 * POST /api/projects/:id/site/readers (owner): adds people to the list. One who is on it gets the
 * new name. 409 "list_full" past SITE_READERS_MOST, 400 "open_ending" for an ending anyone can
 * get, as @gmail.com. Answers as GET …/site/access.
 *
 * DELETE /api/projects/:id/site/readers/:reader: takes one off. Their next click is refused.
 */
export const siteReadersRequest = z.object({
  readers: z
    .array(
      z.object({
        email: siteReaderEmail,
        name: z.string().trim().max(120).default(""),
      }),
    )
    .min(1)
    .max(SITE_READERS_MOST),
});
export type SiteReadersRequest = z.input<typeof siteReadersRequest>;

/** GET /api/projects/:id/site/classes (owner): their courses, to choose one or copy its people. */
export const siteClassesResponse = z.object({
  classes: z.array(
    z.object({ id: z.string(), name: z.string(), people: z.number().int() }),
  ),
});
export type SiteClassesResponse = z.infer<typeof siteClassesResponse>;

/** GET /api/projects/:id/site/classes/:class (owner) */
export const siteClassPeopleResponse = z.object({
  people: z.array(z.object({ email: z.string(), name: z.string() })),
});
export type SiteClassPeopleResponse = z.infer<typeof siteClassPeopleResponse>;

/**
 * POST /api/projects/:id/site/open (any role): the site's address for this person. For a closed
 * site it lets their browser in, once, within two minutes.
 */
export const siteOpenResponse = z.object({ url: z.url() });
export type SiteOpenResponse = z.infer<typeof siteOpenResponse>;
