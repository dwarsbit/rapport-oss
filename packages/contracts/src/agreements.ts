// The processor agreement a teacher needs before they use student accounts: its text, who
// accepted it, and asking someone else to accept it (apps/api/src/agreements/).

import { z } from "zod";

/** A part of an agreement's text. Every place that shows the agreement renders these. */
export const agreementBlock = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: z.string() }),
  z.object({ kind: z.literal("list"), items: z.array(z.string()) }),
  z.object({
    kind: z.literal("table"),
    head: z.array(z.string()),
    rows: z.array(z.array(z.string())),
  }),
]);
export type AgreementBlock = z.infer<typeof agreementBlock>;

export const agreementSection = z.object({
  heading: z.string(),
  blocks: z.array(agreementBlock),
});
export type AgreementSection = z.infer<typeof agreementSection>;

/** One version of the agreement. Its text never changes once someone could accept it. */
export const agreementText = z.object({
  /** Counts up: "1", "2". */
  version: z.string(),
  /** Not approved by a lawyer yet: nobody can accept it on a production server. */
  draft: z.boolean(),
  /** The day it could first be accepted, YYYY-MM-DD. */
  date: z.string(),
  title: z.string(),
  /** Who it is between. */
  parties: z.string(),
  sections: z.array(agreementSection),
  /** What is different from the version before, for those who accepted that one. */
  changes: z.array(z.string()),
});
export type AgreementText = z.infer<typeof agreementText>;

const line = (most: number) => z.string().trim().min(1).max(most);
/** Two capital letters, as in ISO 3166-1. The apps show the country's name in the user's language. */
export const countryCode = z.string().regex(/^[A-Z]{2}$/);

/** Who the agreement is with: the teacher's university or school, or a teacher on their own. */
export const agreementParty = z.enum(["institution", "self"]);
export type AgreementParty = z.infer<typeof agreementParty>;

export const AGREEMENT_INSTITUTION_MOST = 150;
export const AGREEMENT_NAME_MOST = 100;
export const AGREEMENT_MESSAGE_MOST = 500;
/** Days to accept a new version before students can't start new work. */
export const AGREEMENT_VERSION_DAYS = 30;
/** Days between the end of an agreement and deleting what the students did. */
export const AGREEMENT_END_DAYS = 30;

const signer = {
  /** The version that was on the screen; 409 when there is a newer one. */
  version: z.string(),
  name: line(AGREEMENT_NAME_MOST),
  /** "I may accept this agreement for …" */
  authority: z.literal(true),
};

/** POST /api/agreements: the teacher accepts the agreement. */
export const acceptAgreementRequest = z.discriminatedUnion("party", [
  z.object({
    ...signer,
    party: z.literal("institution"),
    institution: line(AGREEMENT_INSTITUTION_MOST),
    country: countryCode,
    role: line(AGREEMENT_NAME_MOST),
  }),
  z.object({ ...signer, party: z.literal("self"), country: countryCode }),
]);
export type AcceptAgreementRequest = z.infer<typeof acceptAgreementRequest>;

/** POST /api/agreements/request: asks someone at the university to accept it. */
export const askAgreementRequest = z.object({
  name: line(AGREEMENT_NAME_MOST),
  email: z.email().max(254).toLowerCase(),
  institution: line(AGREEMENT_INSTITUTION_MOST),
  country: countryCode,
  message: z.string().trim().max(AGREEMENT_MESSAGE_MOST),
});
export type AskAgreementRequest = z.infer<typeof askAgreementRequest>;

/** POST /api/agreements/asked/:token/accept: they accept it. */
export const acceptAskedRequest = z.object({
  ...signer,
  role: line(AGREEMENT_NAME_MOST),
});
export type AcceptAskedRequest = z.infer<typeof acceptAskedRequest>;

/** An agreement someone accepted. */
export const processorAgreement = z.object({
  id: z.string(),
  version: z.string(),
  party: agreementParty,
  /** Null for a teacher on their own. */
  institution: z.string().nullable(),
  country: countryCode,
  signerName: z.string(),
  signerRole: z.string().nullable(),
  signerEmail: z.string(),
  acceptedAt: z.string(),
  endedAt: z.string().nullable(),
  /** After the end: when what the students did is deleted. Null once it is. */
  deletesAt: z.string().nullable(),
});
export type ProcessorAgreement = z.infer<typeof processorAgreement>;

/** What a teacher asked someone else, until it is accepted. */
export const agreementAsked = z.object({
  name: z.string(),
  email: z.string(),
  institution: z.string(),
  country: countryCode,
  message: z.string(),
  sentAt: z.string(),
  /** The page where they accept it, to send in another way. */
  url: z.string(),
  declinedAt: z.string().nullable(),
});
export type AgreementAsked = z.infer<typeof agreementAsked>;

/** GET /api/agreements, and the answer to every change: where the signed-in teacher is with it. */
export const agreementStanding = z.object({
  /** False while this server has no student accounts: nothing asks for an agreement then. */
  needed: z.boolean(),
  /** Student accounts work for this teacher's classes and tutorials. */
  covered: z.boolean(),
  /** The newest version. */
  version: z.string(),
  /** The one that counts now, or else the last one that ended. */
  agreement: processorAgreement.nullable(),
  /** There is a newer version than the one that counts: what changed, and until when to accept it. */
  update: z.object({ changes: z.array(z.string()), acceptBy: z.string() }).nullable(),
  asked: agreementAsked.nullable(),
});
export type AgreementStanding = z.infer<typeof agreementStanding>;

/** GET /api/agreements/asked/:token: what the person who was asked sees. */
export const askedAgreementResponse = z.object({
  teacherName: z.string(),
  teacherEmail: z.string(),
  name: z.string(),
  email: z.string(),
  institution: z.string(),
  message: z.string(),
  status: z.enum(["open", "accepted", "declined"]),
  /** What they accepted, or the newest version while it is open. */
  text: agreementText,
  agreement: processorAgreement.nullable(),
});
export type AskedAgreementResponse = z.infer<typeof askedAgreementResponse>;

/** GET /api/admin/agreements: every agreement, newest first. */
export const adminAgreement = processorAgreement.extend({
  teacherName: z.string(),
  teacherEmail: z.string(),
  via: z.enum(["teacher", "asked", "paper"]),
  /** Not the newest version. */
  outdated: z.boolean(),
});
export type AdminAgreement = z.infer<typeof adminAgreement>;
export const adminAgreementsResponse = z.object({
  version: z.string(),
  draft: z.boolean(),
  agreements: z.array(adminAgreement),
});
export type AdminAgreementsResponse = z.infer<typeof adminAgreementsResponse>;

/** POST /api/admin/agreements: puts in one that was signed on paper. */
export const paperAgreementRequest = z.object({
  /** The teacher's Scholarkit account. */
  teacherEmail: z.email().max(254).toLowerCase(),
  institution: line(AGREEMENT_INSTITUTION_MOST),
  country: countryCode,
  signerName: line(AGREEMENT_NAME_MOST),
  signerRole: line(AGREEMENT_NAME_MOST),
  signerEmail: z.email().max(254).toLowerCase(),
});
export type PaperAgreementRequest = z.infer<typeof paperAgreementRequest>;
