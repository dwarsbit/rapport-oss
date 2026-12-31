import { z } from "zod";
import { mainFileProblem } from "./paths.js";
import {
  teacherQuestion,
  teacherQuestionKind,
  teacherQuestionKinds,
} from "./primer-quizzes.js";
import { siteAccessKind } from "./site-access.js";
import { siteAddress, sitePagePath } from "./site-address.js";
import {
  askedWorkedFields,
  isWorked,
  workedAnswers,
  workedFound,
  workedKeys,
  workedKinds,
} from "./worked-questions.js";

/** GET /api/health */
export const healthResponse = z.object({
  /** "draining" while the copy shuts down: it still answers, but takes no new requests. */
  status: z.enum(["ok", "draining"]),
  database: z.enum(["ok", "unavailable"]),
  /** "off" when this copy runs without Redis (REDIS_URL unset). */
  redis: z.enum(["ok", "unavailable", "off"]),
  version: z.string(),
});
export type HealthResponse = z.infer<typeof healthResponse>;

/**
 * A compile pool on GET /api/health/full: "ok" when at least one of its servers answers, "off"
 * when it has none.
 */
export const compilePoolHealth = z.object({
  state: z.enum(["ok", "unavailable", "off"]),
  /** Servers in the pool, and of those the ones that answered. */
  servers: z.number().int().nonnegative(),
  answering: z.number().int().nonnegative(),
  /** Slots free on the servers that answered. */
  free: z.number().int().nonnegative(),
});
export type CompilePoolHealth = z.infer<typeof compilePoolHealth>;

/**
 * GET /api/health/full, for the uptime monitor: /api/health plus the compile servers, which sit on
 * private networks no outside check can reach. 503 when any part is down.
 */
export const fullHealthResponse = healthResponse.extend({
  compile: z.object({ free: compilePoolHealth, paid: compilePoolHealth }),
});
export type FullHealthResponse = z.infer<typeof fullHealthResponse>;

/**
 * The plan sets the limits of the online services: storage, compile time a day and active
 * review links. Every plan has every service; Plus and Pro are paid. Plus also has a student price,
 * which gives the same plan.
 */
export const plan = z.enum(["free", "plus", "pro"]);
export type Plan = z.infer<typeof plan>;
export const paidPlan = z.enum(["plus", "pro"]);
export type PaidPlan = z.infer<typeof paidPlan>;

/** GET /api/me: the signed-in user. 401 without a session. */
/** A language the account pages and emails can be in. */
export const accountLanguage = z.enum(["en", "de", "es", "fr", "nl"]);
export type AccountLanguage = z.infer<typeof accountLanguage>;

/** The longest account name the account page takes. */
export const MAX_NAME_LENGTH = 100;

export const meResponse = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  emailVerified: z.boolean(),
  createdAt: z.iso.datetime(),
  plan,
  /**
   * The profile photo's address (512 px), or null: the initials show. A photo from Google, Apple
   * or Microsoft sign-in can be the provider's address or a data: URL until the API copies it.
   */
  image: z.string().nullable(),
  /** The interface language chosen for the account pages and emails; null follows the browser. */
  language: accountLanguage.nullable().optional(),
  /** The account's username, which addresses its published sites; null until it has one. */
  username: z.string().nullable().optional(),
});
export type MeResponse = z.infer<typeof meResponse>;

/** Body of every non-2xx response from /api routes outside /api/auth. */
export const errorResponse = z.object({
  error: z.string(),
  message: z.string(),
});
export type ErrorResponse = z.infer<typeof errorResponse>;

// Desktop sign-in: authorization code with PKCE (S256) and a loopback redirect (RFC 8252).
// The services app asks the signed-in user to allow the desktop app, then sends the browser
// to the editor's loopback listener with a one-time code; the editor trades it for a token.

/** PKCE code challenge: base64url SHA-256 of the verifier, no padding. */
export const codeChallenge = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** PKCE code verifier (RFC 7636): 43 to 128 unreserved characters. */
export const codeVerifier = z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/);

/**
 * The editor's loopback redirect: plain http to 127.0.0.1 or [::1] with an explicit port,
 * a plain path, no credentials, query or fragment. "localhost" is refused, as RFC 8252 advises.
 */
export const loopbackRedirectUri = z
  .string()
  .max(200)
  .regex(
    /^http:\/\/(?:127\.0\.0\.1|\[::1\]):([1-9][0-9]{0,4})\/[A-Za-z0-9._~/-]*$/,
    "must be http://127.0.0.1:<port>/… or http://[::1]:<port>/…",
  )
  .refine(
    (value) => Number(/\]?:(\d+)\//.exec(value)?.[1]) <= 65535,
    "port out of range",
  );

/**
 * A phone app's own address (RFC 8252, section 7.1): its id reversed as the scheme. A phone can't
 * keep a loopback address open while the browser is in front, so the browser comes back here.
 */
export const appRedirectUri = z
  .string()
  .regex(
    /^com\.dwarsbit\.(?:waypoint|cursive|binder|rapport):\/callback$/,
    "must be com.dwarsbit.<app>:/callback",
  );

/**
 * A browser extension's own address, which identity.launchWebAuthFlow catches: Chrome's and Edge's
 * https://<extension id>.chromiumapp.org/, Firefox's https://<hash>.extensions.allizom.org/.
 * Only the Binder Clipper signs in this way (`extension: true`).
 */
export const extensionRedirectUri = z
  .string()
  .max(200)
  .regex(
    /^https:\/\/(?:[a-p]{32}\.chromiumapp\.org|[0-9a-f]{40}\.extensions\.allizom\.org)\/[A-Za-z0-9._~/-]*$/,
    "must be https://<id>.chromiumapp.org/… or https://<id>.extensions.allizom.org/…",
  );

/** The extension id in an extension's redirect address: the first part of its host. */
export const extensionIdOf = (redirectUri: string): string =>
  new URL(redirectUri).hostname.split(".")[0] ?? "";

/** Where a desktop or phone app's sign-in, or the Binder Clipper's, sends the browser back to. */
export const desktopRedirectUri = z.union([
  loopbackRedirectUri,
  appRedirectUri,
  extensionRedirectUri,
]);

/**
 * The Scholarkit apps: Polemic (LaTeX), Cursive (Markdown pages), Binder (research binders) and
 * Waypoint (course planning). Every list of apps below is this one.
 */
export const scholarkitApp = z.enum(["polemic", "cursive", "binder", "waypoint"]);
export type ScholarkitApp = z.infer<typeof scholarkitApp>;

/**
 * The apps that sign in through /desktop/authorize: the four above, and Rapport's phone app, which
 * has no projects of its own (its recordings go into binders).
 */
export const signInApp = z.enum([...scholarkitApp.options, "rapport"]);
export type SignInApp = z.infer<typeof signInApp>;

/** POST /api/desktop/authorize (browser session): body. */
export const desktopAuthorizeRequest = z.object({
  codeChallenge,
  redirectUri: desktopRedirectUri,
  state: z.string().min(16).max(200),
  /** The desktop or phone app that asks (the sign-in page's client=…); Polemic when left out. */
  app: signInApp.optional(),
  /** The Binder Clipper in a browser asks (client=clipper; app is binder). */
  extension: z.boolean().optional(),
});
export type DesktopAuthorizeRequest = z.infer<typeof desktopAuthorizeRequest>;

/** POST /api/desktop/authorize: where to send the browser (the loopback URI with code and state). */
export const desktopAuthorizeResponse = z.object({ redirectTo: z.url() });
export type DesktopAuthorizeResponse = z.infer<typeof desktopAuthorizeResponse>;

/** POST /api/desktop/token: body. */
export const desktopTokenRequest = z.object({
  code: z.string().min(1).max(200),
  codeVerifier,
  redirectUri: desktopRedirectUri,
  /** Shown on the account page next to the session, e.g. the computer's name. */
  deviceName: z.string().trim().max(100).optional(),
});
export type DesktopTokenRequest = z.infer<typeof desktopTokenRequest>;

/** POST /api/desktop/token: a bearer token for the API, revoked with DELETE /api/desktop/session. */
export const desktopTokenResponse = z.object({
  token: z.string(),
  /** Slides forward while the token is used. */
  expiresAt: z.iso.datetime(),
  user: meResponse,
});
export type DesktopTokenResponse = z.infer<typeof desktopTokenResponse>;

// Sessions: the browser sessions and desktop tokens of the signed-in user, listed on the
// account page. Tokens never leave the server; sessions are addressed by id.

/** One session of the signed-in user. */
export const sessionInfo = z.object({
  id: z.string(),
  client: z.enum(["browser", "desktop"]),
  /** The name the desktop app sent when it signed in; null for browsers and unnamed devices. */
  deviceName: z.string().nullable(),
  /** The desktop or phone app the session belongs to; null for browsers. */
  app: signInApp.nullable(),
  /** The session is the Binder Clipper's, in the browser deviceName names. */
  extension: z.boolean().optional(),
  userAgent: z.string().nullable(),
  /** Where the session was created. */
  ipAddress: z.string().nullable(),
  createdAt: z.iso.datetime(),
  /** Last use, to within a day. */
  lastActiveAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  /** The session making this request. */
  current: z.boolean(),
});
export type SessionInfo = z.infer<typeof sessionInfo>;

/** GET /api/sessions (browser session): current session first, then most recently used. */
export const sessionsResponse = z.object({ sessions: z.array(sessionInfo) });
export type SessionsResponse = z.infer<typeof sessionsResponse>;

// Sign in with Google, Apple and Microsoft, next to email and password.

export const socialProvider = z.enum(["google", "apple", "microsoft"]);
export type SocialProvider = z.infer<typeof socialProvider>;

/**
 * GET /api/mobile/min-version?app=<app> (public): the oldest phone app version this server still
 * works with, x.y.z. An older app asks to be updated; "0.0.0" while every version works.
 */
export const mobileMinVersionResponse = z.object({ min: z.string() });
export type MobileMinVersionResponse = z.infer<typeof mobileMinVersionResponse>;

/**
 * POST /api/mobile/push (signed in): the phone's push token, from APNs or Firebase, and what it
 * gets. Sent each time the app starts, and when its settings change. DELETE there with `token`
 * when the person signs out or turns notifications off.
 */
export const mobilePushRequest = z.object({
  /** Waypoint's Monday push; Rapport's "A transcript is ready to check". */
  app: z.enum(["waypoint", "rapport"]),
  platform: z.enum(["ios", "android"]),
  token: z.string().trim().min(8).max(4096),
  /** An iPhone build from Xcode, which APNs' sandbox serves. */
  sandbox: z.boolean().default(false),
  /** The study plan of the Monday push, which also refreshes the phone when it changes. */
  project: z.string().max(64).nullable(),
  /** Your week ahead on Monday morning. */
  week: z.boolean(),
  timeZone: z.string().min(1).max(64),
  language: z.string().max(16).nullable().default(null),
});
export type MobilePushRequest = z.infer<typeof mobilePushRequest>;
export const mobilePushDelete = z.object({ token: z.string().trim().min(8).max(4096) });

/**
 * The data a push carries to the app, besides the text it shows: `refresh` for a study plan that
 * changed elsewhere (a quiet push, nothing shown), `week` for the Monday push.
 */
export const pushData = z.object({
  /**
   * refresh and week: Waypoint's; ready: a transcript of Rapport's is ready to check;
   * notification: something new in the account's list of notifications.
   */
  kind: z.enum(["refresh", "week", "ready", "notification"]),
  /** The study plan; for ready, the binder the interview is in; for a notification, its project or "". */
  project: z.string(),
  /** For ready: the recording, which the app opens to check. */
  recording: z.string().optional(),
  /** For a notification: its id, and the page that shows it (`notificationInfo.page`). */
  notification: z.string().optional(),
  page: z.string().optional(),
});
export type PushData = z.infer<typeof pushData>;

/** GET /api/sign-in-methods (public): the providers this server has turned on, in display order. */
export const signInMethodsResponse = z.object({ providers: z.array(socialProvider) });
export type SignInMethodsResponse = z.infer<typeof signInMethodsResponse>;

/** A passkey on the account page. */
export const passkeyInfo = z.object({
  id: z.string(),
  /** Where it is kept, e.g. "iCloud Keychain"; null when unknown. */
  name: z.string().nullable(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});
export type PasskeyInfo = z.infer<typeof passkeyInfo>;

/** GET /api/account/sign-in (browser session): how this account signs in. */
export const accountSignInResponse = z.object({
  /** True when the account has a password. */
  password: z.boolean(),
  /** Providers linked to the account. */
  providers: z.array(socialProvider),
  /** When this browser session signed in; without a password, deleting needs a recent one. */
  signedInAt: z.iso.datetime(),
  /** Two-step verification; null when it is off. */
  twoStep: z
    .object({
      /** When the authenticator app was added. */
      since: z.iso.datetime(),
      /** Unused recovery codes. */
      recoveryCodesLeft: z.number().int().nonnegative(),
    })
    .nullable(),
  passkeys: z.array(passkeyInfo),
  /** Until when this browser skips the code step; null when it isn't trusted. */
  trustedUntil: z.iso.datetime().nullable(),
});
export type AccountSignInResponse = z.infer<typeof accountSignInResponse>;

// Your data: an export of everything the account holds, and deleting the account.

/** Without a password, deleting the account needs a session at most this old. */
export const RECENT_SIGN_IN_MS = 10 * 60_000;

/**
 * POST /api/account/delete (browser session, same Origin). An account with a password confirms
 * with it; one without types its email address after signing in again (RECENT_SIGN_IN_MS).
 */
export const deleteAccountRequest = z.union([
  z.object({ password: z.string().min(1).max(1024) }),
  z.object({ email: z.string().min(1).max(320) }),
]);
export type DeleteAccountRequest = z.infer<typeof deleteAccountRequest>;

// Release news: an email when a new version of an app is out. Double opt-in: an address is on
// the list once its owner opens the link we mail. Admins export the list to a newsletter tool.

/** Where an address joined the list: a form on the website, or the switch on the account page. */
export const newsSource = z.enum(["home", "footer", "news", "account"]);
export type NewsSource = z.infer<typeof newsSource>;

/** POST /api/news/subscribe, from the website (no session). Always answers 202 for a valid address. */
export const newsSubscribeRequest = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  source: newsSource.exclude(["account"]),
});
export type NewsSubscribeRequest = z.infer<typeof newsSubscribeRequest>;

/** What a support message is about, as the Contact support form offers it. */
export const supportTopic = z.enum([
  "question",
  "problem",
  "billing",
  "privacy",
  "idea",
]);
export type SupportTopic = z.infer<typeof supportTopic>;

/** Where a support message was sent from: an app, the account pages or the website. */
export const supportSource = z.enum([
  "polemic",
  "cursive",
  "binder",
  "waypoint",
  "rapport",
  "account",
  "website",
]);
export type SupportSource = z.infer<typeof supportSource>;

/** The longest support message, in characters. */
export const SUPPORT_MESSAGE_MAX = 5000;

/**
 * POST /api/support: a message for Scholarkit support. email is the reply address when nobody
 * is signed in; a signed-in sender's account address is used instead. details is left out
 * when the sender turned "Include details about the app" off. website is a field people don't
 * see: a bot that fills it in gets the usual answer, and nothing is sent.
 */
export const supportRequest = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
  topic: supportTopic,
  message: z.string().trim().min(1).max(SUPPORT_MESSAGE_MAX),
  app: supportSource,
  details: z
    .object({
      version: z.string().trim().max(40).optional(),
      platform: z.enum(["desktop", "web"]).optional(),
      /** Such as "macOS 15.1" or "Windows 11". */
      os: z.string().trim().max(80).optional(),
      /** In the browser only, such as "Firefox 147". */
      browser: z.string().trim().max(60).optional(),
    })
    .nullable()
    .optional(),
  website: z.string().max(200).optional(),
});
export type SupportRequest = z.infer<typeof supportRequest>;

/** What a reporter says is wrong with a page (Report this page). */
export const REPORT_REASONS = [
  "phishing",
  "malware",
  "spam",
  "illegal",
  "copyright",
  "other",
] as const;
export const reportReason = z.enum(REPORT_REASONS);
export type ReportReason = z.infer<typeof reportReason>;
export const REPORT_DETAILS_MAX = 5000;

/**
 * POST /api/reports: a report of a public page, signed in or not, with a solved challenge in the
 * x-altcha header. page is the address the reporter gives; email is where we tell them what we
 * decided. website is the field people don't see, as for support.
 */
export const reportRequest = z.object({
  page: z.string().trim().min(1).max(2000),
  reason: reportReason,
  details: z.string().trim().max(REPORT_DETAILS_MAX).default(""),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
  website: z.string().max(200).optional(),
});
export type ReportRequest = z.infer<typeof reportRequest>;

/** What someone says is wrong with an answer of the assistant (Report under the answer). */
export const ANSWER_REPORT_REASONS = ["harmful", "wrong", "other"] as const;
/** What someone says is wrong with a project that is shared with them. */
export const PROJECT_REPORT_REASONS = [
  "harmful",
  "spam",
  "illegal",
  "copyright",
  "other",
] as const;
export const ANSWER_REPORT_QUESTION_MAX = 10_000;
export const ANSWER_REPORT_ANSWER_MAX = 50_000;

/**
 * POST /api/reports/app (signed in): a report from inside an app, of an answer of the assistant
 * with its question, or of a project someone else shared with the account.
 */
export const appReportRequest = z.discriminatedUnion("about", [
  z.object({
    about: z.literal("answer"),
    app: z.enum(["binder", "cursive"]),
    reason: z.enum(ANSWER_REPORT_REASONS),
    details: z.string().trim().max(REPORT_DETAILS_MAX).default(""),
    question: z.string().trim().max(ANSWER_REPORT_QUESTION_MAX).default(""),
    answer: z.string().trim().min(1).max(ANSWER_REPORT_ANSWER_MAX),
  }),
  z.object({
    about: z.literal("project"),
    project: z.string().min(1).max(100),
    reason: z.enum(PROJECT_REPORT_REASONS),
    details: z.string().trim().max(REPORT_DETAILS_MAX).default(""),
  }),
]);
export type AppReportRequest = z.infer<typeof appReportRequest>;

/**
 * What a report is about: a Cursive site, a Waypoint study plan template, a quiz or a class in
 * Primer, an @username page or a review link; unknown when the address matched none of them. From inside an app: an answer of
 * the assistant, or a project shared with the reporter.
 */
export const reportTargetKind = z.enum([
  "site",
  "template",
  "quiz",
  "class",
  "owner",
  "review",
  "unknown",
  "answer",
  "project",
]);
export type ReportTargetKind = z.infer<typeof reportTargetKind>;
/** A report's state: open, or resolved by taking the page down or dismissing it. "flagged" reasons come from the automatic checks. */
export const reportStatus = z.enum(["open", "taken_down", "dismissed"]);
export type ReportStatus = z.infer<typeof reportStatus>;

/** The grounds an admin gives for taking a page down: they go in the owner's email. */
export const takeDownGround = reportReason;
export type TakeDownGround = ReportReason;

/** A page admins can take down: a site, a template, a quiz, a class or a review link. An @username page goes with its account. */
export const takeDownTarget = z.object({
  kind: z.enum(["site", "template", "quiz", "class", "review"]),
  id: z.string().min(1).max(200),
});
export type TakeDownTarget = z.infer<typeof takeDownTarget>;

/** POST /api/admin/reports/take-down: the page goes offline, its open reports close, the owner gets an email. */
export const takeDownRequest = takeDownTarget
  .extend({
    ground: takeDownGround,
    /** In the owner's email, under the ground. */
    note: z.string().trim().max(1000).optional(),
    /** Also suspend the account behind the page. */
    suspend: z.boolean().default(false),
  })
  .refine((r) => r.ground !== "other" || (r.note ?? "") !== "", {
    message: "Tell the owner what the page breaks",
    path: ["note"],
  });
export type TakeDownRequest = z.infer<typeof takeDownRequest>;

/**
 * POST /api/admin/reports/open: the address that lets the admin in to a reported site that has a
 * password or a list, for an hour. Answers siteOpenResponse. Written to the audit log.
 */
export const openReportedSiteRequest = z.object({ id: z.string().min(1).max(100) });

/** POST /api/admin/reports/dismiss: closes these open reports without action. */
export const dismissReportsRequest = z.object({
  reports: z.array(z.string().min(1).max(100)).min(1).max(500),
});
export type DismissReportsRequest = z.infer<typeof dismissReportsRequest>;

export const adminReportEntry = z.object({
  id: z.string(),
  url: z.string(),
  /** A reporter's reason, or "flagged" for an automatic flag. */
  reason: z.string(),
  details: z.string(),
  reporterEmail: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type AdminReportEntry = z.infer<typeof adminReportEntry>;

/** The reports about one page, in one state. */
export const adminReportGroup = z.object({
  kind: reportTargetKind,
  /** Null for an unknown address. */
  id: z.string().nullable(),
  /** "@maria/notes", "Review link: Thesis" or the address itself. */
  label: z.string(),
  /** The page's address now, or the reported one. */
  url: z.string(),
  owner: z
    .object({
      id: z.string(),
      email: z.string(),
      username: z.string().nullable(),
      plan: z.string(),
      createdAt: z.iso.datetime(),
      suspended: z.boolean(),
    })
    .nullable(),
  /** When the site or template was last published, and its pages. */
  published: z.object({ at: z.iso.datetime(), pages: z.number().int() }).nullable(),
  takenDown: z.object({ at: z.iso.datetime(), ground: z.string() }).nullable(),
  /** A site with a password or a list of people: POST /api/admin/reports/open lets an admin in. */
  closed: z.boolean(),
  reports: z.array(adminReportEntry),
});
export type AdminReportGroup = z.infer<typeof adminReportGroup>;

/** GET /api/admin/reports?status=: the reports in one state, by page, newest first, and the count of each state. */
export const adminReportsResponse = z.object({
  status: reportStatus,
  counts: z.record(reportStatus, z.number().int().nonnegative()),
  groups: z.array(adminReportGroup),
});
export type AdminReportsResponse = z.infer<typeof adminReportsResponse>;

/** The apps that ask people to rate their experience: every app, Primer and Rapport too. */
export const feedbackApp = z.enum([
  "binder",
  "polemic",
  "cursive",
  "waypoint",
  "primer",
  "rapport",
]);
export type FeedbackApp = z.infer<typeof feedbackApp>;

/** Rate your experience: Bad, Good or Great. */
export const feedbackRating = z.enum(["bad", "good", "great"]);
export type FeedbackRating = z.infer<typeof feedbackRating>;

/** Where a rating came from: the help menu, or the card the app shows now and then. */
export const feedbackSource = z.enum(["menu", "card"]);
export type FeedbackSource = z.infer<typeof feedbackSource>;

/** The longest message with a rating, in characters. */
export const FEEDBACK_MESSAGE_MAX = 2000;

/**
 * POST /api/feedback (signed in): a rating of the app, with an optional message. A null rating
 * is the card closed without one, so it waits before asking again; it has no message. mayReply
 * is "You can reply to me": only then does the email to support reply to the sender.
 */
export const feedbackRequest = z
  .object({
    app: feedbackApp,
    rating: feedbackRating.nullable(),
    source: feedbackSource,
    message: z.string().trim().max(FEEDBACK_MESSAGE_MAX).optional(),
    mayReply: z.boolean().optional(),
    /** The app's version, such as 0.14.0. */
    version: z.string().trim().max(40).optional(),
  })
  .refine((r) => r.rating !== null || (r.source === "card" && !r.message), {
    message: "Only a closed card comes without a rating, and without a message",
    path: ["rating"],
  });
export type FeedbackRequest = z.infer<typeof feedbackRequest>;

/**
 * POST /api/activation (signed in): the account took the app's first real step, such as a compile
 * after editing in Polemic or 5 sources in one binder. Counted once per account and app.
 */
export const activationRequest = z.object({ app: feedbackApp });
export type ActivationRequest = z.infer<typeof activationRequest>;

/** GET /api/feedback/prompt?app=binder (signed in): whether the app shows its card now. */
export const feedbackPromptResponse = z.object({ ask: z.boolean() });
export type FeedbackPromptResponse = z.infer<typeof feedbackPromptResponse>;

/** POST /api/news/confirm and /api/news/leave: the token from the link in the email. */
export const newsTokenRequest = z.object({ token: z.string().min(16).max(128) });
export type NewsTokenRequest = z.infer<typeof newsTokenRequest>;

/** GET and PUT /api/account/news: whether the account's address gets the release news. */
export const accountNews = z.object({ subscribed: z.boolean() });
export type AccountNews = z.infer<typeof accountNews>;

/** The account page's email switches: getting started emails and plan limit emails. */
export const accountEmails = z.object({ tips: z.boolean(), limits: z.boolean() });
export type AccountEmails = z.infer<typeof accountEmails>;
export const accountEmailsRequest = accountEmails.partial();

/** GET /api/admin/news: the size of the list. The addresses come only as the CSV export. */
export const adminNewsResponse = z.object({
  confirmed: z.number().int().nonnegative(),
  /** Asked, not confirmed yet; removed after a week. */
  pending: z.number().int().nonnegative(),
  /** Confirmed addresses by where they joined, most first. */
  bySource: z.array(
    z.object({ source: z.string(), count: z.number().int().nonnegative() }),
  ),
  /** Confirmed in the last 7 days. */
  lastWeek: z.number().int().nonnegative(),
  /** Null when Brevo's list doesn't follow ours (its settings aren't set). */
  brevo: z
    .object({
      /** The last nightly check that Brevo's list is the same; null before the first. */
      lastSync: z
        .object({
          startedAt: z.string(),
          /** Null while it runs, or when it stopped (see error). */
          finishedAt: z.string().nullable(),
          added: z.number().int().nonnegative(),
          removed: z.number().int().nonnegative(),
          left: z.number().int().nonnegative(),
          error: z.string().nullable(),
        })
        .nullable(),
    })
    .nullable(),
  /** The monthly emails, newest first. */
  editions: z.array(
    z.object({
      /** The month it covers, YYYY-MM. */
      id: z.string(),
      subject: z.string(),
      /** When it usually goes out, as an ISO time. */
      sendAt: z.string(),
      /** draft: not handed to Brevo; scheduled: Brevo sends it at scheduledAt; sent: that time passed. */
      status: z.enum(["draft", "scheduled", "sent"]),
      scheduledAt: z.string().nullable(),
      /** The admin who scheduled it. */
      scheduledBy: z.string().nullable(),
    }),
  ),
});
export type AdminNewsResponse = z.infer<typeof adminNewsResponse>;

/** POST /api/admin/news/editions/:id/schedule: when Brevo sends it; left out, the edition's own time. */
export const adminNewsScheduleRequest = z.object({
  at: z.iso.datetime({ offset: true }).optional(),
});
export type AdminNewsScheduleRequest = z.infer<typeof adminNewsScheduleRequest>;

/** The apps a news post can be about, in the order their chips show. */
export const NEWS_APPS = [
  "binder",
  "polemic",
  "cursive",
  "waypoint",
  "primer",
  "rapport",
  "automata",
  "figure",
  "logic",
  "formula",
  "chart",
] as const;
export const newsApp = z.enum(NEWS_APPS);
export type NewsApp = z.infer<typeof newsApp>;

export const NEWS_TITLE_MAX = 160;
export const NEWS_SUMMARY_MAX = 400;
export const NEWS_BODY_MAX = 100_000;

/** Addresses under /news that are pages of the website's own. */
const NEWS_OWN_PAGES = ["confirm", "leave", "preview"];

/** The end of a news post's address, /news/<slug>: lowercase letters, digits and dashes. */
export const newsSlug = z
  .string()
  .max(100, "Keep the address under 100 characters")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use lowercase letters, digits and dashes for the address",
  )
  .refine(
    (slug) => !NEWS_OWN_PAGES.includes(slug),
    "The website has a page of its own at this address",
  );

/** GET /api/news/posts and /api/news/preview/<token>: a post as the website shows it. */
export const newsPost = z.object({
  slug: z.string(),
  title: z.string(),
  summary: z.string(),
  /** When it went out; for the preview of a draft, now. */
  publishedAt: z.iso.datetime(),
  apps: z.array(newsApp),
  /** Markdown. */
  body: z.string(),
});
export type NewsPost = z.infer<typeof newsPost>;
/** Every post that is out, newest first. */
export const newsPostsResponse = z.object({ posts: z.array(newsPost) });
export type NewsPostsResponse = z.infer<typeof newsPostsResponse>;

/** draft: no time set; scheduled: goes out by itself at publishAt; published: that time passed. */
export const newsPostStatus = z.enum(["draft", "scheduled", "published"]);
export type NewsPostStatus = z.infer<typeof newsPostStatus>;

/** GET /api/admin/posts: every post, without its text. */
export const adminNewsPostRow = z.object({
  id: z.string(),
  title: z.string(),
  /** Empty until a draft has an address. */
  slug: z.string(),
  apps: z.array(newsApp),
  status: newsPostStatus,
  publishAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});
export type AdminNewsPostRow = z.infer<typeof adminNewsPostRow>;
export const adminNewsPostsResponse = z.object({ posts: z.array(adminNewsPostRow) });
export type AdminNewsPostsResponse = z.infer<typeof adminNewsPostsResponse>;

/** GET /api/admin/posts/<id>, and the answer to every change of the post. */
export const adminNewsPost = adminNewsPostRow.extend({
  summary: z.string(),
  body: z.string(),
  /** Goes up with every change; a save names the one it started from. */
  version: z.number().int(),
  /** The post on the website, by a link only admins get. */
  previewUrl: z.string(),
  /** Its address on the website, once it has one. */
  url: z.string().nullable(),
});
export type AdminNewsPost = z.infer<typeof adminNewsPost>;

/** PUT /api/admin/posts/<id>. A draft may still miss anything. */
export const adminNewsPostRequest = z.object({
  title: z.string().trim().max(NEWS_TITLE_MAX, "Keep the title under 160 characters"),
  summary: z
    .string()
    .trim()
    .max(NEWS_SUMMARY_MAX, "Keep the summary under 400 characters"),
  slug: z.union([z.literal(""), newsSlug]),
  apps: z.array(newsApp).max(NEWS_APPS.length),
  body: z.string().max(NEWS_BODY_MAX, "Keep the post under 100,000 characters"),
  version: z.number().int(),
  /** Whether the editor knows the post is out: saving a draft never changes the website. */
  published: z.boolean(),
});
export type AdminNewsPostRequest = z.infer<typeof adminNewsPostRequest>;

/** POST /api/admin/posts/<id>/publish: now, or at a set time. A time that passed dates the post. */
export const adminNewsPublishRequest = z.object({
  at: z.iso.datetime({ offset: true }).optional(),
  version: z.number().int(),
});
export type AdminNewsPublishRequest = z.infer<typeof adminNewsPublishRequest>;

/** POST /api/admin/posts/pictures (the picture as the body): where it is served. */
export const adminNewsPictureResponse = z.object({ url: z.string() });
export type AdminNewsPictureResponse = z.infer<typeof adminNewsPictureResponse>;

/** The address a title gives a post: "What's new in Binder?" becomes whats-new-in-binder. */
export function newsSlugOf(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80)
    .replace(/^-+|-+$/g, "");
}

/**
 * The ?ref= of a link to Scholarkit, kept on the account it signs up: "review" (a Polemic review
 * link), "site" (a Cursive site), "website", or an ad's own name. Lowercase letters, digits and
 * dashes.
 */
export const signupSource = z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/);

// Billing: Plus and Pro subscriptions. The subscription's price decides the plan; without
// one the user is on Free.

export const billingInterval = z.enum(["month", "year"]);
export type BillingInterval = z.infer<typeof billingInterval>;

/** Subscription statuses. The API maps the provider's own statuses to these. */
export const subscriptionStatus = z.enum([
  "on_trial",
  "active",
  "paused",
  "past_due",
  "unpaid",
  "cancelled",
  "expired",
]);
export type SubscriptionStatus = z.infer<typeof subscriptionStatus>;

/** Who bills a plan or sold credits: Stripe (web and desktop), or Apple or Google (a phone app). */
export const billingSource = z.enum(["stripe", "apple", "google"]);
export type BillingSource = z.infer<typeof billingSource>;

/** The apps that sell plans and credits in their phone versions. Polemic has no phone app. */
export const storeApp = z.enum(["binder", "cursive", "waypoint", "rapport", "primer"]);
export type StoreApp = z.infer<typeof storeApp>;

export const storePlatform = z.enum(["ios", "android"]);
export type StorePlatform = z.infer<typeof storePlatform>;

/** What a store product sells: a plan for a period, or AI credits. */
export type StoreProduct =
  | { kind: "plan"; plan: "plus" | "pro"; student: boolean; interval: BillingInterval }
  /** AI credits, in packs of 1, 5 or 10: the stores sell one product at a time. */
  | { kind: "credit"; credits: number };

/** The phone apps' credit packs, by the end of the product id. */
const STORE_CREDITS = { ai_credit: 1, ai_credits_5: 5, ai_credits_10: 10 } as const;

const STORE_PLANS = {
  plus: { plan: "plus", student: false },
  plus_student: { plan: "plus", student: true },
  pro: { plan: "pro", student: false },
} as const;
const STORE_PERIODS = { monthly: "month", yearly: "year" } as const;

/**
 * What a store product id sells, read from its end; null for an id we never sell. Plans end in the
 * plan and period (`plus.monthly`, `plus_student.yearly`, `pro.monthly`), credits in `ai_credit`, `ai_credits_5` or `ai_credits_10`.
 * Apple's ids start with the app's bundle id, since they must be unique across the developer
 * account (`com.dwarsbit.waypoint.plus.monthly`); Google's are the subscription id and base plan
 * id joined by a dot (`plus.monthly`), or `ai_credit`.
 */
export function storeProductOf(id: string): StoreProduct | null {
  const parts = id.split(".");
  const last = parts.at(-1) ?? "";
  if (Object.hasOwn(STORE_CREDITS, last))
    return {
      kind: "credit",
      credits: STORE_CREDITS[last as keyof typeof STORE_CREDITS],
    };
  const tier = parts.at(-2) ?? "";
  const period = parts.at(-1) ?? "";
  if (!(tier in STORE_PLANS) || !(period in STORE_PERIODS)) return null;
  return {
    kind: "plan",
    ...STORE_PLANS[tier as keyof typeof STORE_PLANS],
    interval: STORE_PERIODS[period as keyof typeof STORE_PERIODS],
  };
}

/** A phone app's store product ids, as storeProductOf reads them. */
export function storeProductIds(platform: StorePlatform, bundleId: string) {
  const id = (tier: keyof typeof STORE_PLANS, period: keyof typeof STORE_PERIODS) =>
    platform === "ios" ? `${bundleId}.${tier}.${period}` : `${tier}.${period}`;
  const credit = (pack: keyof typeof STORE_CREDITS) =>
    platform === "ios" ? `${bundleId}.${pack}` : pack;
  return {
    plusMonthly: id("plus", "monthly"),
    plusYearly: id("plus", "yearly"),
    plusStudentMonthly: id("plus_student", "monthly"),
    plusStudentYearly: id("plus_student", "yearly"),
    proMonthly: id("pro", "monthly"),
    proYearly: id("pro", "yearly"),
    credit: credit("ai_credit"),
    credits5: credit("ai_credits_5"),
    credits10: credit("ai_credits_10"),
  };
}
export type StoreProductIds = ReturnType<typeof storeProductIds>;

/** GET /api/billing (browser session or desktop token). */
export const billingResponse = z.object({
  /** False when this server runs without billing: every account has Pro (self-hosted, development). */
  enabled: z.boolean(),
  /** True when this server offers Plus's student price at checkout. */
  studentPrice: z.boolean(),
  /**
   * False when the account email is a personal address (Gmail, Outlook, …), which can't get the
   * student price. True on servers from before this field.
   */
  studentEmail: z.boolean().default(true),
  plan,
  /** A plan given by Polemic until a date, outside Stripe; null when none is running. */
  grant: z
    .object({ plan: paidPlan, endsAt: z.iso.datetime() })
    .nullable()
    .default(null),
  /** The subscription that decides the plan, or the latest one; null if the user never subscribed. */
  subscription: z
    .object({
      status: subscriptionStatus,
      /** Null when the plan's price is no longer configured on this server. */
      interval: billingInterval.nullable(),
      /** The plan the subscription's price gives; null when the price is no longer configured on this server. */
      plan: paidPlan.nullable(),
      /** On Plus's student price. */
      student: z.boolean(),
      renewsAt: z.iso.datetime().nullable(),
      endsAt: z.iso.datetime().nullable(),
      trialEndsAt: z.iso.datetime().nullable(),
      /** Who bills it; a plan changes only there. Stripe on servers from before this field. */
      source: billingSource.default("stripe"),
      /** For Apple and Google: the phone app it was bought in. */
      app: storeApp.nullable().default(null),
    })
    .nullable(),
});
export type BillingResponse = z.infer<typeof billingResponse>;

/**
 * GET /api/billing/store?app=&platform= (phone app token): what the plan and credits sheets may
 * offer. 404 billing_disabled when the server sells nothing in apps.
 */
export const storeOfferResponse = z.object({
  plan,
  /** Who bills the current plan; null on Free or with only a plan grant. */
  source: billingSource.nullable(),
  /** The phone app a store plan was bought in. */
  app: storeApp.nullable(),
  /**
   * Plans may be bought in this app: on Free, or to move between Plus and Pro when this app's
   * store already bills the plan (the store keeps one subscription per app).
   */
  canBuyPlan: z.boolean(),
  /** Credits may be bought: Plus and Pro, whoever bills the plan. */
  canBuyCredits: z.boolean(),
  /** The account passes the university email check, so Plus's student price shows. */
  student: z.boolean(),
  /** Apple's appAccountToken and Google's obfuscatedAccountId for every purchase. */
  accountToken: z.uuid(),
  products: z.object({
    plusMonthly: z.string(),
    plusYearly: z.string(),
    plusStudentMonthly: z.string(),
    plusStudentYearly: z.string(),
    proMonthly: z.string(),
    proYearly: z.string(),
    /** Credit packs: 1, 5 and 10 credits. */
    credit: z.string(),
    credits5: z.string(),
    credits10: z.string(),
  }),
});
export type StoreOfferResponse = z.infer<typeof storeOfferResponse>;

/** POST /api/billing/apple/transaction (phone app token): a purchase StoreKit just finished. */
export const appleTransactionRequest = z.object({
  app: storeApp,
  /** The transaction's id; the server reads the transaction itself from Apple. */
  transactionId: z.string().regex(/^\d{1,32}$/),
});
export type AppleTransactionRequest = z.infer<typeof appleTransactionRequest>;

/** POST /api/billing/google/purchase (phone app token): a purchase Play Billing just finished. */
export const googlePurchaseRequest = z.object({
  app: storeApp,
  productId: z.string().min(1).max(200),
  purchaseToken: z.string().min(1).max(4096),
});
export type GooglePurchaseRequest = z.infer<typeof googlePurchaseRequest>;

/**
 * Both purchase routes answer what the purchase did. 409 other_account when the purchase belongs
 * to another Scholarkit account (bought while signed in there).
 */
export const storePurchaseResponse = z.object({
  kind: z.enum(["plan", "credit"]),
  plan,
  /** Credits the purchase added; 0 for a plan, or for credits already added before. */
  credits: z.number().int().nonnegative(),
});
export type StorePurchaseResponse = z.infer<typeof storePurchaseResponse>;

/** POST /api/billing/checkout (browser session): body. */
export const checkoutRequest = z
  .object({
    plan: paidPlan,
    interval: billingInterval,
    /** Plus only, for the student price: the university or college the user studies at. Not verified. */
    student: z
      .object({
        institution: z
          .string()
          .trim()
          .min(1, "Enter your university or college")
          .max(200),
      })
      .optional(),
  })
  .refine((body) => !body.student || body.plan === "plus", {
    message: "The student price is for Plus only",
    path: ["student"],
  });
export type CheckoutRequest = z.infer<typeof checkoutRequest>;

/** POST /api/billing/checkout and POST /api/billing/portal: where to send the browser. */
export const billingRedirectResponse = z.object({ url: z.url() });
export type BillingRedirectResponse = z.infer<typeof billingRedirectResponse>;

/** The most extra AI credits one checkout buys. */
export const MAX_CREDITS_AT_ONCE = 10;

/**
 * POST /api/billing/credits (browser session, same origin): a one-time Stripe Checkout for extra
 * AI credits, Plus and Pro only. Answers `billingRedirectResponse`; 403 plus_needed on Free,
 * 404 credits_unavailable when the server sells none.
 */
export const creditsCheckoutRequest = z.object({
  credits: z.number().int().min(1).max(MAX_CREDITS_AT_ONCE),
});
export type CreditsCheckoutRequest = z.infer<typeof creditsCheckoutRequest>;

/**
 * The AI budget in credits, as people see it: never in euros. Rounded down to one decimal, so a
 * meter never promises more than is left.
 */
export const aiCredits = z.object({
  /** The plan's credits a month: 1 on Plus, 3 on Pro. */
  perMonth: z.number().nonnegative(),
  /** What is left of this month's credits. */
  monthLeft: z.number().nonnegative(),
  /** Bought credits left, used after the month's. */
  extra: z.number().nonnegative(),
  /** Bought credits don't expire, so always null; kept for apps from before that. */
  extraEndsAt: z.iso.datetime().nullable(),
});
export type AiCredits = z.infer<typeof aiCredits>;

/** What a plan's cloud compile is counted over: a UTC month, a week from Monday (UTC) or a UTC day. */
export const compilePeriod = z.enum(["month", "week", "day"]);
export type CompilePeriod = z.infer<typeof compilePeriod>;

/**
 * GET /api/usage (browser session or desktop token): the plan and what the user has used of it.
 * Compile time is the time each compile held a compile slot, failed ones too, counted per period:
 * a month on Free, a week on Plus, a day on Pro.
 */
export const usageResponse = z.object({
  plan,
  storage: z.object({
    usedBytes: z.number().int().nonnegative(),
    limitBytes: z.number().int().positive(),
  }),
  compile: z.object({
    /** Share of the period's compile time used, rounded to the nearest whole percent, at most 100. */
    usedPercent: z.number().int().min(0).max(100),
    /** Start of the next period. */
    resetsAt: z.iso.datetime(),
    /** Left out by servers from before periods, which count per UTC day. */
    period: compilePeriod.optional(),
    /**
     * Sold as unlimited (Pro): the apps show no meter, as the share is of a fair-use limit that is
     * never shown. Left out by servers from before.
     */
    unlimited: z.boolean().optional(),
  }),
  reviewLinks: z.object({
    /** Unexpired review links across the user's projects. */
    count: z.number().int().nonnegative(),
    /** Null: unlimited. */
    limit: z.number().int().positive().nullable(),
  }),
  /**
   * The AI budget this UTC month: the assistant, Practice, Waypoint's imports, OCR, search by
   * meaning and Rapport on Scholarkit's models all spend from it. Null on Free or when the server
   * has no model. Left out by servers from before the assistant.
   */
  assistant: z
    .object({
      /** Share of this month's credits used; bought credits are on top. */
      usedPercent: z.number().int().min(0).max(100),
      resetsAt: z.iso.datetime(),
      /** Left out by servers from before credits. */
      credits: aiCredits.optional(),
    })
    .nullable()
    .optional(),
  /** Whether extra AI credits can be bought on this server. Left out by servers from before. */
  creditsForSale: z.boolean().optional(),
});
export type UsageResponse = z.infer<typeof usageResponse>;

/**
 * GET /api/plans (public): what the website says about the plans. Compile time is given only as
 * how many times Free's amount each plan gets per average month, rounded down (whole numbers to
 * 10, then multiples of 5), so the minutes stay on the server.
 */
export const plansResponse = z.object({
  compileMultiple: z.object({
    free: z.number().int().positive(),
    plus: z.number().int().positive(),
    pro: z.number().int().positive(),
  }),
  /**
   * How many times Plus's monthly AI budget Pro gets (Free gets none). Left out by servers from
   * before the assistant.
   */
  assistantMultiple: z.object({ pro: z.number().int().positive() }).optional(),
  /** What each plan's cloud compile is counted over. Left out by servers from before periods. */
  compilePeriod: z
    .object({ free: compilePeriod, plus: compilePeriod, pro: compilePeriod })
    .optional(),
  /**
   * The plans whose cloud compile is sold as unlimited, under a fair-use rule (Pro); their
   * compileMultiple is not for showing. Left out by servers from before.
   */
  compileUnlimited: z.array(plan).optional(),
  /** The longest one compile runs, in seconds, by plan. Left out by servers from before it. */
  compileLimitSeconds: z
    .object({
      free: z.number().int().positive(),
      plus: z.number().int().positive(),
      pro: z.number().int().positive(),
    })
    .optional(),
});
export type PlansResponse = z.infer<typeof plansResponse>;

// Projects (phase 5): a local folder published from the desktop app. Its text files sync as one
// Yjs document over the WebSocket at SYNC_PATH or the document routes below (Hocuspocus; the document name is the project
// id, the token a desktop bearer token); binary assets go through the asset routes by hash.

/** Hocuspocus endpoint, on the services app's origin (ws: or wss:). */
export const SYNC_PATH = "/api/sync";

/**
 * A WebSocket on the apps' own hosts, signed in with the session cookie, that tells an open page
 * when something its account lists has changed: a SignalMessage, which carries no data. The page
 * reads the list again.
 */
export const SIGNALS_PATH = "/api/signals";
/**
 * `recordings`: Rapport's list. `projects`: which projects the account can open, a name or a role.
 * `tasks`: the account's work in the background (GET /api/tasks). `notifications`: its list of
 * notifications, or what is read (GET /api/notifications).
 */
export type SignalKind = "recordings" | "projects" | "tasks" | "notifications";
/** `ready` once, when the page is listening: from then on it hears every change. */
export type SignalMessage = { ready: true } | { changed: SignalKind };

/**
 * POST /api/projects/:id/sync-ticket (desktop token only): a ticket a desktop app opens the
 * project's live connection at SYNC_PATH with, in place of its token, which stays in the app's
 * native side. Good for one project, for expiresInSeconds; the app asks for a new one on each
 * reconnect. `shared` says whether anyone else is in the project (the owner has members, or you
 * are one): desktop apps connect live only then.
 */
export const syncTicketResponse = z.object({
  ticket: z.string(),
  shared: z.boolean(),
  expiresInSeconds: z.number().int().positive(),
});
export type SyncTicketResponse = z.infer<typeof syncTicketResponse>;

/** What a user may do in a project. Owners and editors write while the owner's storage has room. */
export const projectRole = z.enum(["owner", "editor", "commenter", "viewer"]);
export type ProjectRole = z.infer<typeof projectRole>;

/** Roles a review link can grant. */
export const linkRole = z.enum(["commenter", "viewer"]);
export type LinkRole = z.infer<typeof linkRole>;

export const projectName = z.string().trim().min(1).max(200);

/**
 * Where a project is edited. "desktop": a folder published one way from the desktop app, which
 * stays its source of truth, so the browser only reads it. "online": made in the browser and
 * edited there. "linked": a desktop folder that syncs both ways (phase 5b), so the browser edits
 * it too; the desktop app switches a "desktop" project to it.
 */
export const projectSource = z.enum(["desktop", "online", "linked"]);
export type ProjectSource = z.infer<typeof projectSource>;

/** The signed-in user's server storage: assets, Yjs documents and snapshots of the projects they own. limitBytes follows the plan. */
export const storageUsage = z.object({
  usedBytes: z.number().int().nonnegative(),
  limitBytes: z.number().int().positive(),
});
export type StorageUsage = z.infer<typeof storageUsage>;

/**
 * The app a project belongs to: "polemic", a LaTeX project of the editor, "cursive", a folder of
 * Markdown pages, "binder", a research binder (Markdown items with their PDFs and kept pages), or
 * "waypoint", a term of courses (Markdown files of deadlines, tracker items and topics). All keep
 * their files in the same document layout and sync the same way.
 */
export const projectApp = scholarkitApp;
export type ProjectApp = z.infer<typeof projectApp>;

export const projectInfo = z.object({
  id: z.string(),
  name: z.string(),
  /** Servers before Cursive leave it out. */
  app: projectApp.default("polemic"),
  role: projectRole,
  /** `photo` is the address of the owner's profile photo (128 px); missing from older servers. */
  owner: z.object({ id: z.string(), name: z.string(), photo: z.string().nullish() }),
  source: projectSource,
  /** False for commenters and viewers, and in the browser for projects published one way from the desktop app. */
  writable: z.boolean(),
  /** The team the caller has the project through, when it isn't theirs and they weren't invited. */
  team: z.object({ id: z.string(), name: z.string() }).optional(),
  /**
   * What the teams the project is shared with allow, the strictest of each: the apps offer only
   * the AI it allows, and hide review links and publishing when they're off. Missing for a
   * project no team shares, and from older servers.
   */
  policies: z
    .object({
      ai: z.enum(["ours", "own", "local", "off"]),
      reviewLinks: z.enum(["allowed", "off"]),
      reviewLinkDays: z.number().int().positive().nullable(),
      publishing: z.boolean(),
      outsideSharing: z.enum(["allowed", "read_only", "off"]),
    })
    .optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ProjectInfo = z.infer<typeof projectInfo>;

/**
 * GET /api/projects: projects the user owns or is a member of, newest first. ?app=cursive lists
 * Cursive's projects, ?app=binder Binder's and ?app=all every app's; without it the editor's, so
 * an editor from before Cursive never lists a project it can't open.
 */
export const projectsQuery = z.object({
  app: z.enum([...projectApp.options, "all"]).default("polemic"),
});

export const projectsResponse = z.object({
  projects: z.array(projectInfo),
  storage: storageUsage,
});
export type ProjectsResponse = z.infer<typeof projectsResponse>;

/**
 * POST /api/projects: body. Answers with a ProjectInfo. Desktop apps before linked projects leave
 * out source; newer ones send "linked".
 */
export const createProjectRequest = z.object({
  name: projectName,
  source: projectSource.default("desktop"),
  app: projectApp.default("polemic"),
});
export type CreateProjectRequest = z.infer<typeof createProjectRequest>;

/**
 * PATCH /api/projects/:id (owner): body. source "linked" turns a "desktop" project into a linked
 * one, once the desktop app syncs it both ways; other projects keep their source.
 */
export const updateProjectRequest = z
  .object({ name: projectName.optional(), source: z.literal("linked").optional() })
  .refine(
    (body) => body.name !== undefined || body.source !== undefined,
    "Send a name or a source",
  );
export type UpdateProjectRequest = z.infer<typeof updateProjectRequest>;

// Usernames: an account's name in the addresses of its published sites, <SITES_URL>/@<username>/.
// An account gets one the first time it publishes, made from its name, and can change it. The
// old name then leads to the new one for USERNAME_REDIRECT_DAYS, and nobody else can take it.

/** Names nobody can take: our products, and names people could mistake for us. */
export const RESERVED_USERNAMES = [
  "about",
  "abuse",
  "account",
  "admin",
  "administrator",
  "api",
  "app",
  "binder",
  "blog",
  "cursive",
  "dwarsbit",
  "help",
  "info",
  "legal",
  "mail",
  "moderator",
  "official",
  "waypoint",
  "polemic",
  "postmaster",
  "privacy",
  "root",
  "scholarkit",
  "security",
  "sites",
  "staff",
  "status",
  "support",
  "system",
  "team",
  "terms",
  "webmaster",
  "www",
] as const;

/** How long an old username leads to the new one after a change. */
export const USERNAME_REDIRECT_DAYS = 90;

/** A username: 3 to 30 lowercase letters, digits and hyphens, a letter or digit at each end. */
export const username = z
  .string()
  .regex(
    /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/,
    "Use 3 to 30 lowercase letters, digits and hyphens, with a letter or digit at each end",
  )
  .refine(
    (name) => !(RESERVED_USERNAMES as readonly string[]).includes(name),
    "This username is reserved",
  );

/**
 * GET /api/account/username: the account's username, the address of its page of published
 * sites (null while publishing is off or it has no username), and the old usernames that still
 * lead to it.
 */
export const usernameResponse = z.object({
  username: z.string().nullable(),
  pageUrl: z.url().nullable(),
  previous: z.array(
    z.object({
      username: z.string(),
      /** When the old name stops leading here and anyone can take it. */
      until: z.iso.datetime(),
    }),
  ),
});
export type UsernameResponse = z.infer<typeof usernameResponse>;

/**
 * PUT /api/account/username (browser session): changes the username and answers with a
 * UsernameResponse. 409 "username_taken"; 429 "rate_limited" after too many changes.
 */
export const setUsernameRequest = z.object({ username });
export type SetUsernameRequest = z.infer<typeof setUsernameRequest>;

// Sites: a Cursive project published as a website, at <SITES_URL>/@<username>/<slug>/, where the
// username is the owner's. The server renders the project's Markdown pages when the owner
// publishes; publishing again replaces them. <SITES_URL>/@<username> lists the owner's sites.

/** Names a site can't take. */
export const RESERVED_SITE_SLUGS = [
  "about",
  "account",
  "admin",
  "api",
  "app",
  "assets",
  "blog",
  "cursive",
  "docs",
  "help",
  "home",
  "legal",
  "login",
  "polemic",
  "pricing",
  "privacy",
  "projects",
  "robots",
  "settings",
  "sign-in",
  "sign-up",
  "sites",
  "static",
  "status",
  "support",
  "terms",
  "www",
] as const;

/** A site's name: 3 to 40 lowercase letters, digits and hyphens, a letter or digit at each end. */
export const siteSlug = z
  .string()
  .regex(
    /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/,
    "Use 3 to 40 lowercase letters, digits and hyphens, with a letter or digit at each end",
  )
  .refine(
    (slug) => !(RESERVED_SITE_SLUGS as readonly string[]).includes(slug),
    "This address is reserved",
  );

/**
 * The looks a site can take. "default" is Cursive's own; the others bring their colors,
 * typefaces and shapes to every page, slide and quiz of the site.
 */
export const SITE_THEMES = [
  "default",
  "journal",
  "plum",
  "blueprint",
  "midnight",
  "poster",
] as const;
export const siteTheme = z.enum(SITE_THEMES);
export type SiteTheme = z.infer<typeof siteTheme>;

export const siteInfo = z.object({
  slug: z.string(),
  /** <SITES_URL>/@<username>/<slug>/ */
  url: z.url(),
  title: z.string(),
  pages: z.number().int().nonnegative(),
  theme: siteTheme,
  /** The site has a Map page: how its pages connect. A server from before maps leaves it out. */
  map: z.boolean().optional(),
  /** When the pages were last published. */
  publishedAt: z.iso.datetime(),
  /** Where the owner's sites page shows the site. A server from before sites pages leaves it out. */
  placement: z.enum(["pin", "list", "off"]).optional(),
  /**
   * Whether the owner asks search engines to leave the site out. They are asked for a closed site
   * too, whatever this says. An older server leaves it out.
   */
  noindex: z.boolean().optional(),
  /** Whether readers need a password or a place on a list. An older server leaves it out. */
  closed: z.boolean().optional(),
  /** The project whose site this one is below; null on the owner's sites page. */
  parent: z.string().nullable().optional(),
});
export type SiteInfo = z.infer<typeof siteInfo>;

/** A site of the owner's that another one can be put below. */
export const siteAbove = z.object({
  projectId: z.string(),
  title: z.string(),
  url: z.url(),
  /** What its own pages' addresses start with: a site below it takes such an address over. */
  paths: z.array(z.string()),
});
export type SiteAbove = z.infer<typeof siteAbove>;

/** Where a project's site stands, or can stand, among the owner's other sites. */
export const siteNesting = z.object({
  /** The sites it can be put below: none when it has sites below it, or is the front page. */
  above: z.array(siteAbove),
  /** How many sites are below this one. */
  below: z.number().int().nonnegative(),
  /** Whether the owner's sites page shows this site in place of the list we make. */
  front: z.boolean(),
});
export type SiteNesting = z.infer<typeof siteNesting>;

/**
 * GET /api/projects/:id/site (any role): the published site, or null; a free name made from the
 * project's name; the owner's username, or the one the first publish will give them; and what
 * the owner's site addresses start with, <SITES_URL>/@<username>/.
 */
export const siteResponse = z.object({
  site: siteInfo.nullable(),
  suggestedSlug: z.string(),
  username: z.string(),
  /** Whether the owner has the username yet; false until their first publish. */
  usernameSaved: z.boolean(),
  baseUrl: z.url(),
  /** <SITES_URL>/@<username>: the page that lists the owner's sites. */
  ownerPageUrl: z.url(),
  /**
   * The themes the owner's plan gives: every theme on Plus and Pro, only "default" on Free. A
   * server from before plan themes leaves it out: every theme.
   */
  themes: z.array(siteTheme).optional(),
  /** How many of the owner's other sites are pinned on their sites page, of MAX_PINNED_SITES. */
  pinned: z.number().int().nonnegative().optional(),
  /** Left out for someone who can't put sites below other sites yet, and by an older server. */
  nesting: siteNesting.optional(),
});
export type SiteResponse = z.infer<typeof siteResponse>;

/**
 * POST /api/projects/:id/site (owner): body. Publishes the project's pages as they are on the
 * server now and answers with the SiteInfo. An owner without a username gets one first. slug sets or changes the address; without it the
 * site keeps its address, or takes the suggested one the first time. 409 "slug_taken". theme sets
 * the site's look; without it the site keeps the one it has, or takes "default" the first time.
 * Themes other than "default" come with Plus and Pro: 403 "theme_unavailable" for another one on
 * Free, and a site that has one from an earlier plan gets "default" when it is published again.
 * map adds a Map page, on every plan; without it the site keeps what it has, or none the first time.
 */
export const publishSiteRequest = z.object({
  slug: siteSlug.optional(),
  theme: siteTheme.optional(),
  map: z.boolean().optional(),
  /**
   * Where the owner's sites page shows the site: pinned as a card, in the list, or not at all.
   * Without it the site keeps its place, or is listed the first time. 409 "pins_full" past
   * MAX_PINNED_SITES.
   */
  placement: z.enum(["pin", "list", "off"]).optional(),
  /**
   * Asks search engines to leave the site out, wherever it is shown. Without it the site keeps
   * what it has, or can be found the first time.
   */
  noindex: z.boolean().optional(),
  /**
   * The project whose site this one goes below, or null for right below the sites page. Without it
   * the site stays where it is. 409 "parent_unavailable" when that site can't have sites below it,
   * or this one has some itself.
   */
  parent: z.string().max(100).nullable().optional(),
});
export type PublishSiteRequest = z.infer<typeof publishSiteRequest>;

// Own domains: a published site, or the owner's sites page, at an address of the owner's own, as
// notes.example.org instead of scholark.it/@<username>/<slug>/. Pro only. The owner proves the
// domain is theirs with a TXT record and points it at us with a CNAME; we check both, then serve
// the site there with a certificate of its own. A sites page domain also serves every site of the
// owner without a domain of its own, at <domain>/<slug>/.

/**
 * A domain as the owner types it, made plain: lowercase, without "https://", a path, a port or
 * the closing dot, and an international name in its ASCII form (xn--). "" when nothing usable is
 * left. The schema below says whether the result is a domain we take.
 */
export function plainDomain(input: string): string {
  let value = input.trim().toLowerCase();
  if (!value) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(value)) value = `http://${value}`;
  try {
    return new URL(value).hostname.replace(/\.$/, "");
  } catch {
    return "";
  }
}

/**
 * A domain for a site: two labels or more of letters, digits and hyphens (no hyphen at either
 * end), at most 253 characters, ending in a name of letters. Not an IP address.
 */
export const siteDomainName = z
  .string()
  .max(253, "This domain is too long")
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/,
    "Enter a domain, as notes.example.org",
  );

/** Where a domain is: waiting for its records, served, broken (the records went), or parked after a downgrade. */
export const SITE_DOMAIN_STATUSES = ["pending", "live", "broken", "parked"] as const;
export const siteDomainStatus = z.enum(SITE_DOMAIN_STATUSES);
export type SiteDomainStatus = z.infer<typeof siteDomainStatus>;

/** A DNS record the owner adds at their domain's provider, and whether our last check found it. */
export const domainRecord = z.object({
  type: z.enum(["TXT", "CNAME"]),
  /** The full name, as "_scholarkit.notes.example.org". */
  name: z.string(),
  value: z.string(),
  found: z.boolean(),
});
export type DomainRecord = z.infer<typeof domainRecord>;

export const domainInfo = z.object({
  domain: siteDomainName,
  /** https://<domain>/ */
  url: z.url(),
  /**
   * The domain the owner registered, which their DNS provider lists: example.org for
   * notes.example.org, and the domain itself when it is one. Most providers ask for a record's
   * name without it ("notes", "_scholarkit.notes"), so the apps show and copy that part.
   */
  zone: z.string(),
  status: siteDomainStatus,
  /** The TXT record that proves the domain is the owner's, then the CNAME that points it at us. */
  records: z.array(domainRecord),
  /**
   * Where the CNAME points now when it points elsewhere, so the owner can see what to change;
   * null when it points at us or nothing was found.
   */
  pointsTo: z.string().nullable(),
  /** The old scholark.it address sends readers to the domain (301); false keeps both working. */
  redirect: z.boolean(),
  /** Whether the domain has its certificate yet; a live domain without one still waits a few minutes. */
  secure: z.boolean(),
  checkedAt: z.iso.datetime().nullable(),
  /** When we check again by ourselves; null when we don't. */
  nextCheckAt: z.iso.datetime().nullable(),
  liveAt: z.iso.datetime().nullable(),
  /** A broken or parked domain is disconnected then, unless it is fixed (or the plan upgraded) first. */
  removeAt: z.iso.datetime().nullable(),
});
export type DomainInfo = z.infer<typeof domainInfo>;

/**
 * GET /api/projects/:id/site/domain (owner) and GET /api/account/domain: the site's or the
 * sites page's domain, or null. limit is how many domains the owner's plan has, sites and sites
 * page together (0 below Pro); used how many they have. available is false when this server
 * serves no own domains.
 */
export const domainResponse = z.object({
  domain: domainInfo.nullable(),
  limit: z.number().int().nonnegative(),
  used: z.number().int().nonnegative(),
  available: z.boolean(),
});
export type DomainResponse = z.infer<typeof domainResponse>;

/**
 * PUT /api/projects/:id/site/domain (owner, published site) and PUT /api/account/domain: connect a
 * domain, or put another one in place of the one there. Answers with the DomainResponse; the
 * domain starts pending. 403 "domains_unavailable" below Pro or past the limit; 409
 * "domain_taken" when another site or account has it (the TXT record wins: an owner whose record
 * is there and the holder's isn't takes it over); 400 "invalid_domain" for one of our own hosts.
 */
export const setDomainRequest = z.object({
  domain: z.string().transform(plainDomain).pipe(siteDomainName),
  redirect: z.boolean().optional(),
});
export type SetDomainRequest = z.input<typeof setDomainRequest>;

/** PATCH /api/projects/:id/site/domain and PATCH /api/account/domain: change how the old address behaves. */
export const updateDomainRequest = z.object({ redirect: z.boolean() });
export type UpdateDomainRequest = z.infer<typeof updateDomainRequest>;

// The owner's sites page, <SITES_URL>/@<username>: a profile above the sites, with the pinned
// ones first as cards. Every plan has it. The account page's Sites page section edits it.

/** The most sites pinned on a sites page. */
export const MAX_PINNED_SITES = 4;
export const MAX_PROFILE_LINKS = 6;

/** The kinds of profile links, each with its own icon. */
export const PROFILE_LINK_KINDS = [
  "orcid",
  "website",
  "scholar",
  "bluesky",
  "mastodon",
  "github",
  "linkedin",
] as const;
export const profileLinkKind = z.enum(PROFILE_LINK_KINDS);
export type ProfileLinkKind = z.infer<typeof profileLinkKind>;

/** A link on the sites page: an ORCID iD, or a web address for the other kinds. */
export const profileLink = z
  .object({
    kind: profileLinkKind,
    value: z.string().trim().min(1).max(300),
  })
  .refine(
    (link) =>
      link.kind === "orcid"
        ? /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(link.value)
        : /^https:\/\/[^\s/]+\.[^\s]+$/.test(link.value),
    {
      error:
        "Use an ORCID iD like 0000-0002-1825-0097, or a web address that starts with https://",
    },
  );
export type ProfileLink = z.infer<typeof profileLink>;

export const sitesProfile = z.object({
  /** One line under the name. */
  headline: z.string().trim().max(120).optional(),
  /** A few lines of Markdown: bold, italics and links. */
  about: z.string().trim().max(400).optional(),
  links: z.array(profileLink).max(MAX_PROFILE_LINKS).optional(),
  /** Asks search engines to leave out the list we make. A request without it keeps what is set. */
  noindex: z.boolean().optional(),
});
export type SitesProfile = z.infer<typeof sitesProfile>;

/** A site as the Sites page section lists it. */
export const sitesPageSite = z.object({
  projectId: z.string(),
  slug: z.string(),
  title: z.string(),
  url: z.url(),
  pages: z.number().int().nonnegative(),
  publishedAt: z.iso.datetime(),
  placement: z.enum(["pin", "list", "off"]),
});
export type SitesPageSite = z.infer<typeof sitesPageSite>;

/**
 * GET /api/account/sites-page: the profile and the account's published sites, pinned ones first
 * in their order, then the others newest first. null `pageUrl`: no username yet, so no page.
 */
export const sitesPageResponse = z.object({
  profile: sitesProfile,
  sites: z.array(sitesPageSite),
  pageUrl: z.url().nullable(),
});
export type SitesPageResponse = z.infer<typeof sitesPageResponse>;

/** The sites below a project's site, for a ```sites block in the editor. */
export const sitesBelowResponse = z.object({
  sites: z.array(
    z.object({
      /** Its name in the address: how the block names it. */
      slug: z.string(),
      title: z.string(),
      url: z.string(),
      closed: z.boolean(),
      /** What its home page starts with; empty for a closed site. */
      description: z.string(),
      logo: z.string().nullable(),
      accent: z.string().nullable(),
      onAccent: z.string().nullable(),
    }),
  ),
});
export type SitesBelowResponse = z.infer<typeof sitesBelowResponse>;

/** A site in the overview of an account's sites. */
export const siteOverviewItem = z.object({
  projectId: z.string(),
  slug: z.string(),
  title: z.string(),
  url: z.url(),
  /** The project whose site it is below; null right below the sites page. */
  parent: z.string().nullable(),
  /** Whether the sites page shows this site in place of the list we make. */
  front: z.boolean(),
  /** Whether the site has a live domain of its own. */
  ownDomain: z.boolean(),
  access: siteAccessKind,
  /** How many lines its list of people has; only for access "list". */
  readers: z.number().int().nonnegative(),
  /** What the owner chose; a closed site is left out of search engines either way. */
  noindex: z.boolean(),
  publishedAt: z.iso.datetime(),
  /** The site's own color as #rrggbb, or null. */
  accent: z.string().nullable(),
  /** What its own pages' addresses start with: a site below it takes such an address over. */
  paths: z.array(z.string()),
});
export type SiteOverviewItem = z.infer<typeof siteOverviewItem>;

/** GET /api/account/sites: every site of the account by where it stands. 404 while it is hidden. */
export const sitesOverviewResponse = z.object({
  sites: z.array(siteOverviewItem),
  /** The sites page's address: its domain, or <SITES_URL>/@<username>. Null without a username. */
  pageUrl: z.url().nullable(),
  /** Whether search engines are asked to leave out the list we make. */
  noindex: z.boolean(),
  /** Whether this server serves own domains. */
  ownDomains: z.boolean(),
  /**
   * The sites page's own domain in whatever state it is, so the overview can show one that is
   * still being connected or stopped working; null without one.
   */
  pageDomain: domainInfo.nullable(),
});
export type SitesOverviewResponse = z.infer<typeof sitesOverviewResponse>;

/**
 * PATCH /api/account/sites/:projectId: moves a site, or changes whether it is indexed, without
 * publishing it again. 409 "parent_unavailable" as for publishing. Answers with the overview.
 */
export const siteMoveRequest = z.object({
  parent: z.string().max(100).nullable().optional(),
  noindex: z.boolean().optional(),
});
export type SiteMoveRequest = z.infer<typeof siteMoveRequest>;

/**
 * PUT /api/account/sites: the front page of the sites page, null for the list we make, and
 * whether that list is indexed. 409 "front_unavailable" for a site that can't be it.
 */
export const sitesFrontRequest = z.object({
  front: z.string().max(100).nullable().optional(),
  noindex: z.boolean().optional(),
});
export type SitesFrontRequest = z.infer<typeof sitesFrontRequest>;

/**
 * PUT /api/account/sites-page: the profile, and each site's place, pinned ones in their order.
 * Sites left out keep theirs. 400 past MAX_PINNED_SITES pins.
 */
export const sitesPageRequest = z.object({
  profile: sitesProfile.optional(),
  sites: z
    .array(
      z.object({ projectId: z.string(), placement: z.enum(["pin", "list", "off"]) }),
    )
    .max(500)
    .optional(),
});
export type SitesPageRequest = z.infer<typeof sitesPageRequest>;

// A site's own look: its name, logo, icons, header links, footer line, accent color and
// typefaces. The owner sets them in Cursive's Customize site panel; they are kept per project
// (so before the first publish too) and go into the pages when the site is published. Plus
// gives the name, logo, icons, share image, header links and footer line; Pro adds the accent
// color, the typefaces and leaving out "Published with Cursive". Free sites keep the
// default look. Everything here is checked data: no CSS or HTML of the owner's own.

/** The typefaces a site can take for its headings and its text. */
export const SITE_FONTS = [
  "source-serif-4",
  "literata",
  "newsreader",
  "inter",
  "ibm-plex-sans",
  "atkinson-hyperlegible",
  "dm-sans",
] as const;
export const siteFont = z.enum(SITE_FONTS);
export type SiteFont = z.infer<typeof siteFont>;

/** A color as #rrggbb. */
export const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a color like #1f6b52");

/**
 * A file of the project the look uses, uploaded first with PUT /api/projects/:id/assets/:hash;
 * `name` is the name its address ends with.
 */
export const siteStyleFile = z.object({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  name: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[^/\\\s]+$/, "A file name without slashes or spaces"),
});
export type SiteStyleFile = z.infer<typeof siteStyleFile>;

/** A link in the site's header: a page of the site, by its file in the project, or a web address. */
export const siteHeaderLink = z
  .object({
    label: z.string().trim().min(1).max(40),
    page: z.string().min(1).max(600).optional(),
    url: z
      .url({
        protocol: /^https$/,
        error: "Use a web address that starts with https://",
      })
      .max(500)
      .optional(),
  })
  .refine((link) => (link.page === undefined) !== (link.url === undefined), {
    error: "A link goes to a page or to a web address",
  });
export type SiteHeaderLink = z.infer<typeof siteHeaderLink>;

export const MAX_SITE_HEADER_LINKS = 6;
export const MAX_SITE_FOOTER = 200;

export const siteStyle = z.object({
  /** The site's name in its header, tab and share card; empty: the project's name. */
  name: z.string().trim().max(80).optional(),
  /** Square or wide; shown left of the name. */
  logo: siteStyleFile.nullable().optional(),
  /** The browser tab and home screen icon: a square PNG (180 px) the app makes from the logo. */
  icon: siteStyleFile.nullable().optional(),
  /** The picture a shared link shows: 1200 × 630 PNG, made by the app or the owner's own. */
  shareImage: siteStyleFile.nullable().optional(),
  links: z.array(siteHeaderLink).max(MAX_SITE_HEADER_LINKS).optional(),
  /** The page list on the left; on phones it stays in the menu. Default true. */
  pageList: z.boolean().optional(),
  /** One line of Markdown: bold, italics and links. */
  footer: z.string().trim().max(MAX_SITE_FOOTER).optional(),
  /** Pro: one color; the site works out its shades for light and dark. */
  accent: hexColor.nullable().optional(),
  headingFont: siteFont.nullable().optional(),
  textFont: siteFont.nullable().optional(),
  /** Pro: leave out "Published with Cursive". Report this page always stays. */
  whiteLabel: z.boolean().optional(),
});
export type SiteStyle = z.infer<typeof siteStyle>;

/**
 * What the owner's plan lets a site use: `brand` (Plus and Pro) the name, logo, icons, share
 * image, header links and footer line; `look` (Pro) the accent color, typefaces and white label.
 */
export const siteStyleAllowed = z.object({ brand: z.boolean(), look: z.boolean() });
export type SiteStyleAllowed = z.infer<typeof siteStyleAllowed>;

/** GET and PUT /api/projects/:id/site/style (any role reads, the owner writes; body: SiteStyle). */
export const siteStyleResponse = z.object({
  style: siteStyle,
  allowed: siteStyleAllowed,
  /** The pages the site would have, for header links: the project file and its title. */
  pages: z.array(z.object({ path: z.string(), title: z.string() })).optional(),
});
export type SiteStyleResponse = z.infer<typeof siteStyleResponse>;

/**
 * POST /api/projects/:id/site/preview (owner): the home page as the site would show it with
 * this look, as one HTML document with its styles, typefaces and pictures inside, no scripts,
 * for a sandboxed frame. Options the plan doesn't give are left out, as publishing would.
 */
export const sitePreviewRequest = z.object({
  style: siteStyle,
  theme: siteTheme.optional(),
  /** Show the light or dark look, as a reader's switch would; without it, the system's. */
  scheme: z.enum(["light", "dark"]).optional(),
});
export type SitePreviewRequest = z.infer<typeof sitePreviewRequest>;
export const sitePreviewResponse = z.object({ html: z.string() });
export type SitePreviewResponse = z.infer<typeof sitePreviewResponse>;

// Learners: readers of a published tutorial (a site with quizzes or assignments). They start
// anonymous, with their progress in the browser. Signing in keeps the progress on the server and
// lets them hand in assignments; the site's owner sees their name, email address, progress and
// work. They sign in with a student account (students.ts), or with a Scholarkit account on a
// server without those.

/** GET /api/learn/site?site=<username>/<slug> (public): what the sign-in page says about the site. */
export const learnSiteResponse = z.object({
  /** The site's address now: "<username>/<slug>". */
  address: siteAddress,
  title: z.string(),
  url: z.url(),
  author: z.string(),
});
export type LearnSiteResponse = z.infer<typeof learnSiteResponse>;

/**
 * POST /api/learn/authorize (browser session, from the services app only): signs the user in to
 * one site as a learner. Answers with where to send the browser: the page they came from, with a
 * token for that site in the fragment. 403 "learner_accounts_unavailable" when the owner's plan
 * has no learner accounts.
 */
export const learnAuthorizeRequest = z.object({
  site: siteAddress,
  returnPath: sitePagePath.default(""),
});
export type LearnAuthorizeRequest = z.infer<typeof learnAuthorizeRequest>;
export const learnAuthorizeResponse = z.object({ redirectTo: z.url() });
export type LearnAuthorizeResponse = z.infer<typeof learnAuthorizeResponse>;

/** What an assignment is graded on: one row of its rubric. */
export const rubricCriterion = z.object({
  criterion: z.string(),
  points: z.number().int().nonnegative(),
});
export type RubricCriterion = z.infer<typeof rubricCriterion>;

/** The author's grade for handed-in work. */
export const learnerGrade = z.object({
  score: z.number().int().nonnegative(),
  /** The points per criterion, in the order of the rubric the work was graded on; empty without one. */
  criteria: z.array(z.number().int().nonnegative()),
  feedback: z.string(),
  gradedAt: z.iso.datetime(),
});
export type LearnerGrade = z.infer<typeof learnerGrade>;

export const learnerSubmissionInfo = z.object({
  page: z.string(),
  pageTitle: z.string(),
  assignment: z.string(),
  title: z.string(),
  text: z.string(),
  /** A file handed in with the text. GET /api/projects/:id/learners/:userId/file?page=…&assignment=… sends it. */
  file: z
    .object({
      name: z.string(),
      size: z.number().int().nonnegative(),
      contentType: z.string(),
    })
    .nullable(),
  /** The assignment as the published site has it now: null when the site no longer has it. */
  points: z.number().int().nonnegative().nullable(),
  rubric: z.array(rubricCriterion),
  grade: learnerGrade.nullable(),
  submittedAt: z.iso.datetime(),
});
export type LearnerSubmissionInfo = z.infer<typeof learnerSubmissionInfo>;

export const learnerInfo = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  /** Pages of the published site they marked complete. */
  pagesDone: z.number().int().nonnegative(),
  /** Points from quizzes answered correctly and from graded assignments. */
  points: z.number().int().nonnegative(),
  lastActiveAt: z.iso.datetime(),
  submissions: z.array(learnerSubmissionInfo),
});
export type LearnerInfo = z.infer<typeof learnerInfo>;

/** GET /api/projects/:id/learners (owner): everyone signed in to the project's site, by name. */
export const learnersResponse = z.object({
  /** What the published site has now: its pages and the points its quizzes and assignments give. */
  pages: z.number().int().nonnegative(),
  points: z.number().int().nonnegative(),
  learners: z.array(learnerInfo),
});
export type LearnersResponse = z.infer<typeof learnersResponse>;

/** The longest feedback on handed-in work. */
export const MAX_FEEDBACK_CHARS = 10_000;

/**
 * PUT /api/projects/:id/learners/:userId/grade (owner): grades what a learner handed in and
 * answers with the LearnerGrade. With a rubric, `criteria` holds the points per criterion and the
 * score is their sum; without one, `score` is the grade. Points above what the assignment gives
 * are refused. 404 "no_such_submission". DELETE with the same query takes the grade away.
 */
export const gradeRequest = z.object({
  page: sitePagePath,
  assignment: z.string().min(1).max(40),
  score: z.number().int().min(0).max(100_000).optional(),
  criteria: z.array(z.number().int().min(0).max(1000)).max(100).optional(),
  feedback: z.string().max(MAX_FEEDBACK_CHARS).default(""),
});
export type GradeRequest = z.infer<typeof gradeRequest>;

/** A review link. Its token is shown only once, in CreateReviewLinkResponse. */
export const reviewLinkInfo = z.object({
  id: z.string(),
  role: linkRole,
  /** Null: the link works until it is deleted. */
  expiresAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  /**
   * False when the owner's plan has fewer active review links than the owner has links: only the
   * newest unexpired ones work, the others answer 403 "link_inactive" until the owner deletes
   * links or upgrades.
   */
  active: z.boolean(),
});
export type ReviewLinkInfo = z.infer<typeof reviewLinkInfo>;

/** GET /api/projects/:id/links (owner). */
export const reviewLinksResponse = z.object({ links: z.array(reviewLinkInfo) });
export type ReviewLinksResponse = z.infer<typeof reviewLinksResponse>;

/**
 * POST /api/projects/:id/links (owner): body. 409 "review_link_limit" when the owner's plan has
 * no active review link left (Free has one, across all projects).
 */
export const createReviewLinkRequest = z.object({
  role: linkRole,
  expiresInDays: z.number().int().min(1).max(365).optional(),
});
export type CreateReviewLinkRequest = z.infer<typeof createReviewLinkRequest>;

/** A review link's code in a short address, <SITES_URL>/<code>: 10 letters and digits. */
export const reviewLinkCode = z.string().regex(/^[A-Za-z0-9]{10}$/);

/**
 * POST /api/projects/:id/links: the new link with its URL (<PUBLIC_URL>/r/<token>) and, when the
 * server has a sites host, the same link as a short address (<SITES_URL>/<token>).
 */
export const createReviewLinkResponse = reviewLinkInfo.extend({
  url: z.url(),
  shortUrl: z.url().optional(),
});
export type CreateReviewLinkResponse = z.infer<typeof createReviewLinkResponse>;

/** GET /api/review/:token (no session needed): what the link opens. 404 when unknown or expired. */
export const reviewLinkResponse = z.object({
  project: z.object({ id: z.string(), name: z.string() }),
  role: linkRole,
  /** The latest published version, which the review page shows; null before the first publish. */
  snapshot: z.object({ id: z.string(), createdAt: z.iso.datetime() }).nullable(),
});
export type ReviewLinkResponse = z.infer<typeof reviewLinkResponse>;

// Members and invites (phase 5b). The owner invites people by email; the invite page signs them
// up or in, then adds the project to their account. Editors write with a free account, and what
// they add counts against the owner's storage. Only the owner invites and manages members.

/**
 * Roles an invite grants. A Polemic project takes editor or commenter; Cursive and Binder have no
 * comments, so theirs take editor or viewer (inviteRolesFor).
 */
export const inviteRole = z.enum(["editor", "commenter", "viewer"]);
export type InviteRole = z.infer<typeof inviteRole>;

/** The roles an invite to a project of this app can grant, and a member of it can be given. */
export const inviteRolesFor = (app: ProjectApp): readonly InviteRole[] =>
  app === "polemic" ? ["editor", "commenter"] : ["editor", "viewer"];

/** Roles a member can have; viewer only on members from before invites. */
export const memberRole = projectRole.exclude(["owner"]);
export type MemberRole = z.infer<typeof memberRole>;

export const projectMemberInfo = z.object({
  userId: z.string(),
  name: z.string(),
  /** Only the owner sees members' addresses. */
  email: z.string().optional(),
  /** The address of their profile photo (128 px), or null; missing from older servers. */
  photo: z.string().nullish(),
  role: memberRole,
  addedAt: z.iso.datetime(),
});
export type ProjectMemberInfo = z.infer<typeof projectMemberInfo>;

/** An invite not yet accepted. Its token is only in the email. */
export const projectInviteInfo = z.object({
  id: z.string(),
  email: z.string(),
  role: inviteRole,
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export type ProjectInviteInfo = z.infer<typeof projectInviteInfo>;

/**
 * GET /api/projects/:id/members: members, oldest first, and open invites, newest first. Members
 * see each other's names and roles; addresses and invites are for the owner.
 */
export const projectMembersResponse = z.object({
  members: z.array(projectMemberInfo),
  invites: z.array(projectInviteInfo),
  /** The teams the project is shared with; missing from older servers. */
  teams: z.array(z.lazy(() => projectTeamInfo)).optional(),
  /** For the owner: the teams they are in that the project can be shared with now. */
  shareTeams: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
  /**
   * For the owner: whether their plan lets them invite someone else (Plus while there is room,
   * Pro always). Members already in the project stay either way. Missing from older servers, where everyone can invite.
   */
  canInvite: z.boolean().optional(),
  /**
   * For the owner: the people the project is shared with, members and open invites together, and
   * how many the owner's plan allows (0 on Free, 2 on Plus, null on Pro: no limit). Missing from
   * older servers.
   */
  people: z
    .object({
      count: z.number().int().nonnegative(),
      limit: z.number().int().nonnegative().nullable(),
    })
    .optional(),
});
export type ProjectMembersResponse = z.infer<typeof projectMembersResponse>;

/**
 * POST /api/projects/:id/invites (owner): body. Emails the invite and answers with a
 * ProjectInviteInfo (201). The role is one of inviteRolesFor the project's app. Inviting an
 * address again sends a new email with a new link and role.
 * 409 "already_member" for someone in the project, 429 "too_many_invites" past the hourly limit,
 * 403 "sharing_unavailable" when the owner's plan doesn't include sharing (Free), 403
 * "share_limit" when the project already has as many people as the plan allows (Plus).
 */
export const createInviteRequest = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  role: inviteRole,
});
export type CreateInviteRequest = z.infer<typeof createInviteRequest>;

/** PATCH /api/projects/:id/members/:userId (owner): body, a role of inviteRolesFor. Answers with the ProjectMemberInfo. */
export const updateMemberRequest = z.object({ role: inviteRole });
export type UpdateMemberRequest = z.infer<typeof updateMemberRequest>;

/** GET /api/invites/:token (no session needed): what the invite opens. 404 when unknown or expired. */
export const inviteResponse = z.object({
  project: z.object({ id: z.string(), name: z.string() }),
  /** The app the project opens in. */
  app: projectApp.default("polemic"),
  /** Null when the account that sent it is gone. */
  invitedBy: z.string().nullable(),
  role: inviteRole,
  /** The address the invite went to; any signed-in account can accept it. */
  email: z.string(),
  expiresAt: z.iso.datetime(),
});
export type InviteResponse = z.infer<typeof inviteResponse>;

/** POST /api/invites/:token/accept (signed in): adds the project and answers with its ProjectInfo. */

// Teams (groups, phase 1). A team holds personal accounts. Its owner needs Pro; the people in it
// can be on any plan. A project's owner shares it with a team they are in, and everyone in the
// team gets the role. When the owner leaves Pro the team stays and its projects stay shared, but
// new invites and new shares wait (TeamInfo.active).

/** owner (pays with Pro, one per team), admin (manages the team with the owner) or member. */
export const teamRole = z.enum(["owner", "admin", "member"]);
export type TeamRole = z.infer<typeof teamRole>;

/** The roles an invite to a team grants, and a member can be given. */
export const teamInviteRole = teamRole.exclude(["owner"]);
export type TeamInviteRole = z.infer<typeof teamInviteRole>;

export const teamName = z.string().trim().min(1).max(100);
/** One line under the team's name; empty without one. */
export const teamDescription = z.string().trim().max(200);

export const teamInfo = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  /** The caller's role. */
  role: teamRole,
  owner: z.object({ id: z.string(), name: z.string() }),
  /** Everyone in the team, its owner included. */
  memberCount: z.number().int().positive(),
  /** Projects shared with the team. */
  projectCount: z.number().int().nonnegative(),
  /** The owner is on Pro: invites and new shares work. Members and shared projects stay either way. */
  active: z.boolean(),
  /** The team asks for two-step verification to open its projects. */
  twoStep: z.boolean().optional(),
  createdAt: z.iso.datetime(),
});
export type TeamInfo = z.infer<typeof teamInfo>;

/** GET /api/teams: the teams the user is in, oldest first, and whether their plan lets them create one (Pro). */
export const teamsResponse = z.object({
  teams: z.array(teamInfo),
  canCreate: z.boolean(),
});
export type TeamsResponse = z.infer<typeof teamsResponse>;

/**
 * POST /api/teams: body. Answers with the TeamInfo (201). 403 "teams_unavailable" without Pro,
 * 409 "too_many_teams" past the limit of teams one person owns.
 */
export const createTeamRequest = z.object({
  name: teamName,
  description: teamDescription.optional(),
});
export type CreateTeamRequest = z.infer<typeof createTeamRequest>;

/** PATCH /api/teams/:id (owner or admin): body. Answers with the TeamInfo. */
export const updateTeamRequest = z.object({
  name: teamName.optional(),
  description: teamDescription.optional(),
});
export type UpdateTeamRequest = z.infer<typeof updateTeamRequest>;

export const teamMemberInfo = z.object({
  userId: z.string(),
  name: z.string(),
  /** Only the owner and admins see addresses. */
  email: z.string().optional(),
  /** The address of their profile photo (128 px), or null. */
  photo: z.string().nullish(),
  role: teamRole,
  addedAt: z.iso.datetime(),
  /** For the owner and admins: the account has two-step verification or a passkey. */
  twoStep: z.boolean().optional(),
});
export type TeamMemberInfo = z.infer<typeof teamMemberInfo>;

/** An invite to a team not yet accepted. Its token is only in the email. */
export const teamInviteInfo = z.object({
  id: z.string(),
  email: z.string(),
  role: teamInviteRole,
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export type TeamInviteInfo = z.infer<typeof teamInviteInfo>;

/** A project shared with a team, as the team's page lists it. */
export const teamProjectInfo = z.object({
  id: z.string(),
  name: z.string(),
  app: projectApp,
  /** The role everyone in the team gets. */
  role: inviteRole,
  owner: z.object({ id: z.string(), name: z.string() }),
  sharedAt: z.iso.datetime(),
});
export type TeamProjectInfo = z.infer<typeof teamProjectInfo>;

/**
 * GET /api/teams/:id (anyone in the team): the team, its people (owner first, then oldest
 * first), its projects (newest first) and, for the owner and admins, its open invites.
 */
export const teamResponse = z.object({
  team: teamInfo,
  members: z.array(teamMemberInfo),
  invites: z.array(teamInviteInfo),
  projects: z.array(teamProjectInfo),
});
export type TeamResponse = z.infer<typeof teamResponse>;

/**
 * POST /api/teams/:id/invites (owner or admin): body. Emails the invite and answers with a
 * TeamInviteInfo (201). 409 "already_member", 429 "too_many_invites", 403 "teams_unavailable"
 * while the owner isn't on Pro.
 */
export const createTeamInviteRequest = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  role: teamInviteRole,
});
export type CreateTeamInviteRequest = z.infer<typeof createTeamInviteRequest>;

/** PATCH /api/teams/:id/members/:userId (owner or admin): body. Answers with the TeamMemberInfo. */
export const updateTeamMemberRequest = z.object({ role: teamInviteRole });
export type UpdateTeamMemberRequest = z.infer<typeof updateTeamMemberRequest>;

/** GET /api/team-invites/:token (no session needed): the team the invite opens. 404 when unknown or expired. */
export const teamInviteResponse = z.object({
  team: z.object({ id: z.string(), name: z.string() }),
  /** Null when the account that sent it is gone. */
  invitedBy: z.string().nullable(),
  role: teamInviteRole,
  /** Only an account with this address can accept it. */
  email: z.string(),
  expiresAt: z.iso.datetime(),
});
export type TeamInviteResponse = z.infer<typeof teamInviteResponse>;

/** POST /api/team-invites/:token/accept (signed in, the invited address): joins and answers with the TeamInfo. */

/**
 * What a team asks of everyone who opens its projects, the project's owner included. A project
 * shared with several teams follows the strictest of each.
 * - twoStep: a sign-in with two-step verification or a passkey; providersCount lets Google, Apple
 *   and Microsoft sign-in count too.
 * - outsideSharing: people invited to a team project who aren't in the team: "allowed",
 *   "read_only" (they can comment or read, never edit) or "off" (they can't open it).
 * - reviewLinks: "off", or "allowed" for at most reviewLinkDays days (null: as long as the owner sets).
 * - publishing: team projects can be published as sites.
 * - ai: "ours" (our models, your own key, a model on your computer and AI apps you connect),
 *   "own" (your own key or a model on your computer), "local" (a model on your computer) or "off".
 * - transcription: Rapport transcribes recordings in team binders on our servers.
 */
export const teamPolicies = z.object({
  twoStep: z.boolean().default(false),
  providersCount: z.boolean().default(true),
  outsideSharing: z.enum(["allowed", "read_only", "off"]).default("allowed"),
  reviewLinks: z.enum(["allowed", "off"]).default("allowed"),
  reviewLinkDays: z.number().int().min(1).max(365).nullable().default(null),
  publishing: z.boolean().default(true),
  ai: z.enum(["ours", "own", "local", "off"]).default("ours"),
  transcription: z.boolean().default(true),
});
export type TeamPolicies = z.infer<typeof teamPolicies>;
export type TeamAiPolicy = TeamPolicies["ai"];

/** One change to a team's policies, as the team page's history lists it. */
export const teamPolicyChange = z.object({
  /** Null when that account is gone. */
  by: z.string().nullable(),
  at: z.iso.datetime(),
  changes: z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() })),
});
export type TeamPolicyChange = z.infer<typeof teamPolicyChange>;

/**
 * GET /api/teams/:id/policies (anyone in the team): the policies, and for the owner and admins
 * the history of changes, newest first, with how many people don't use two-step verification
 * yet. PUT (owner or admin) takes a TeamPolicies and answers the same.
 */
export const teamPoliciesResponse = z.object({
  policies: teamPolicies,
  history: z.array(teamPolicyChange),
  /** People in the team whose account has neither two-step verification nor a passkey. */
  withoutTwoStep: z.number().int().nonnegative(),
});
export type TeamPoliciesResponse = z.infer<typeof teamPoliciesResponse>;

/**
 * 403 "two_step_required": a team the project is shared with asks for two-step verification, and
 * this sign-in didn't use it. Turning it on and signing in again opens the project.
 */
export const twoStepRequiredResponse = errorResponse.extend({
  team: z.object({ id: z.string(), name: z.string() }),
  /** Google, Apple or Microsoft sign-in counts too. */
  providersCount: z.boolean(),
});
export type TwoStepRequiredResponse = z.infer<typeof twoStepRequiredResponse>;

/** A team a project is shared with, as its Share dialog lists it. */
export const projectTeamInfo = z.object({
  id: z.string(),
  name: z.string(),
  /** The role everyone in the team gets. */
  role: inviteRole,
  memberCount: z.number().int().positive(),
});
export type ProjectTeamInfo = z.infer<typeof projectTeamInfo>;

/**
 * POST /api/projects/:id/teams (the project's owner, who is in the team): body. Shares the
 * project with the team, or changes the role it has, and answers with the ProjectTeamInfo. The
 * role is one of inviteRolesFor the project's app. 403 "teams_unavailable" for a new share while
 * the team's owner isn't on Pro. DELETE /api/projects/:id/teams/:teamId stops sharing it (the
 * project's owner, or the team's owner or an admin).
 */
export const shareTeamRequest = z.object({ teamId: z.string(), role: inviteRole });
export type ShareTeamRequest = z.infer<typeof shareTeamRequest>;

/** An asset's address: SHA-256 of its bytes, lowercase hex. */
export const assetHash = z.string().regex(/^[0-9a-f]{64}$/);

export const assetInfo = z.object({
  hash: assetHash,
  size: z.number().int().nonnegative(),
  contentType: z.string(),
  createdAt: z.iso.datetime(),
});
export type AssetInfo = z.infer<typeof assetInfo>;

/**
 * GET /api/projects/:id/assets (any role): the stored assets, so the desktop app uploads only
 * missing ones. PUT /api/projects/:id/assets/:hash (writable) takes the raw bytes and answers
 * 201 with an AssetInfo, or 200 when the asset was already stored; GET .../assets/:hash serves them.
 */
export const assetsResponse = z.object({ assets: z.array(assetInfo) });
export type AssetsResponse = z.infer<typeof assetsResponse>;

// The document over HTTP, for the desktop app's Publish (phase 5a): the editor keeps its own copy
// of the Yjs document and exchanges updates with the server's, as a WebSocket client would.
// Updates applied here reach the WebSocket clients of the same document.

/**
 * POST /api/projects/:id/document/sync (any role): body. The state vector of the caller's copy
 * (Y.encodeStateVector), base64; an empty copy sends the vector of an empty document.
 */
export const documentSyncRequest = z.object({ stateVector: z.base64() });
export type DocumentSyncRequest = z.infer<typeof documentSyncRequest>;

/** POST /api/projects/:id/document/sync: what the caller's copy lacks, and the server's vector. */
export const documentSyncResponse = z.object({
  /** Y.encodeStateAsUpdate(server, stateVector), base64. */
  update: z.base64(),
  /** The server's state vector, base64: the caller sends Y.encodeStateAsUpdate(copy, it). */
  stateVector: z.base64(),
});
export type DocumentSyncResponse = z.infer<typeof documentSyncResponse>;

// POST /api/projects/:id/document/update (writable) takes a Yjs update as the raw body
// (application/octet-stream) and answers 204; 400 invalid_update, 413 update_too_large or
// quota_exceeded.

/** A published version: the document as it was, and the PDF and SyncTeX compiled from it. */
export const snapshotInfo = z.object({
  id: z.string(),
  /** The main .tex file, project-relative. */
  main: z.string().nullable(),
  /** Asset hashes of the PDF and its .synctex.gz; null when the owner published without them. */
  pdf: assetHash.nullable(),
  synctex: assetHash.nullable(),
  /** Bytes of the stored document state. */
  size: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
});
export type SnapshotInfo = z.infer<typeof snapshotInfo>;

/**
 * POST /api/projects/:id/snapshots (owner): body. Publishes the server's document
 * as it is now; upload the PDF and SyncTeX as assets first. Answers 201 with a SnapshotInfo, or
 * 409 snapshot_assets_missing when an asset is not stored.
 */
export const publishSnapshotRequest = z.object({
  main: z
    .string()
    .refine(
      (path) => mainFileProblem(path) === null,
      "main must be a project-relative .tex file",
    )
    .optional(),
  pdf: assetHash.optional(),
  synctex: assetHash.optional(),
});
export type PublishSnapshotRequest = z.infer<typeof publishSnapshotRequest>;

export const snapshotAssetsMissing = errorResponse.extend({
  error: z.literal("snapshot_assets_missing"),
  missing: z.array(assetHash),
});
export type SnapshotAssetsMissing = z.infer<typeof snapshotAssetsMissing>;

/** GET /api/projects/:id/snapshots (any role): newest first. */
export const snapshotsResponse = z.object({ snapshots: z.array(snapshotInfo) });
export type SnapshotsResponse = z.infer<typeof snapshotsResponse>;

// Snapshots (phase 5b): the project's history. While the project changes, the server keeps its
// document once an hour; older ones are thinned out. Any member can look back at them, and the
// owner and editors can restore the whole project or single files. A restore is an edit like
// any other: it reaches every copy of the project, and the project as it was just before is kept
// as a snapshot too. The owner and editors also take snapshots themselves, with or without a
// name; those stay until someone deletes them.

/**
 * published: for review links; hourly: taken while the project changes; restore: just before a
 * restore; manual: someone took it.
 */
export const snapshotKind = z.enum(["published", "hourly", "restore", "manual"]);
export type SnapshotKind = z.infer<typeof snapshotKind>;

export const historySnapshot = z.object({
  id: z.string(),
  kind: snapshotKind,
  /** What someone called it; only manual ones have a name. */
  name: z.string().nullable(),
  /** Bytes of the stored document state. */
  size: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
});
export type HistorySnapshot = z.infer<typeof historySnapshot>;

/** GET /api/projects/:id/history (any role): every kind, newest first. */
export const historyResponse = z.object({ snapshots: z.array(historySnapshot) });
export type HistoryResponse = z.infer<typeof historyResponse>;

/** The longest name of a snapshot. */
export const SNAPSHOT_NAME_MAX = 100;

/** A snapshot's name; empty means none. */
const snapshotName = z
  .string()
  .trim()
  .max(SNAPSHOT_NAME_MAX)
  .transform((name) => name || null)
  .nullable();

/**
 * POST /api/projects/:id/history (owner and editors): body. Keeps the server's document as it is
 * now. It counts toward the owner's storage. Answers 201 with a HistorySnapshot, or 413
 * quota_exceeded.
 */
export const takeSnapshotRequest = z.object({ name: snapshotName.optional() });
export type TakeSnapshotRequest = z.input<typeof takeSnapshotRequest>;

/**
 * PATCH /api/projects/:id/history/:snapshotId (owner and editors): body. Answers with the
 * HistorySnapshot, or 409 not_manual for a snapshot nobody took by hand. DELETE on the same path
 * answers 204, or 409 published for a version that review links show.
 */
export const renameSnapshotRequest = z.object({ name: snapshotName });
export type RenameSnapshotRequest = z.input<typeof renameSnapshotRequest>;

/** GET /api/projects/:id/history/:snapshotId (any role): the project's files as the snapshot holds them. */
export const historyFilesResponse = z.object({
  snapshot: historySnapshot,
  files: z.array(z.object({ path: z.string(), text: z.string() })),
  assets: z.array(
    z.object({
      path: z.string(),
      hash: assetHash,
      size: z.number().int().nonnegative(),
      type: z.string(),
    }),
  ),
});
export type HistoryFilesResponse = z.infer<typeof historyFilesResponse>;

/**
 * POST /api/projects/:id/history/:snapshotId/restore (owner and editors): body. Without paths the
 * whole project goes back to the snapshot, except comments, which stay as they are; with paths
 * only those files do (a path the snapshot lacks is deleted). Answers 204.
 */
export const restoreSnapshotRequest = z.object({
  paths: z.array(z.string().min(1).max(1024)).min(1).max(1000).optional(),
});
export type RestoreSnapshotRequest = z.infer<typeof restoreSnapshotRequest>;

// The review page (phase 5a step 4): a review link's holder reads the latest snapshot, its PDF
// and SyncTeX, and the project's comments, and a commenter link adds comments. Comments are
// files in the document (.polemic/comments/<id>.json), as the desktop app keeps them on disk.

/** Where the project's comments live, one JSON file per comment. */
export const COMMENTS_DIR = ".polemic/comments";

/** The categories the desktop app knows; it shows anything else as a note. */
export const commentCategory = z.enum([
  "change",
  "source",
  "question",
  "wording",
  "verify",
  "note",
]);
export type CommentCategory = z.infer<typeof commentCategory>;

/** The anchored text and its 1-based line when the comment was made; the text is the truth. */
export const commentAnchor = z.object({
  text: z.string().min(1).max(10_000),
  line: z.number().int().positive(),
});
export type CommentAnchor = z.infer<typeof commentAnchor>;

/** Who wrote a comment from the review page: an account's name, or a name the reviewer typed. */
export const commentAuthor = z.object({
  name: z.string(),
  /** False for a typed name: anyone with the link could have written it. */
  verified: z.boolean(),
});
export type CommentAuthor = z.infer<typeof commentAuthor>;

/** A comment file as the desktop app writes it, plus what the review page adds. */
export const projectComment = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
  /** Project-relative path of the file it is about. */
  file: z.string(),
  category: z.string(),
  text: z.string(),
  /** Milliseconds since 1970. */
  createdAt: z.number().int().nonnegative(),
  resolved: z.boolean(),
  /** Null: about the whole file. */
  anchor: commentAnchor.nullable(),
  /** Absent for the owner's own comments. */
  author: commentAuthor.optional(),
  /** The comment this one answers. */
  replyTo: z.string().optional(),
  /** A reply to a suggestion's note (the desktop app's key for it). */
  suggestion: z.string().optional(),
});
export type ProjectComment = z.infer<typeof projectComment>;

/**
 * POST /api/projects/:id/comments/:commentId/notice (a member who can comment): a comment was
 * written or resolved in the app, so the others can be told. Answers 204, or 404 `not_found`
 * while the comment hasn't reached the server.
 */
export const commentNoticeRequest = z.object({ what: z.enum(["added", "resolved"]) });
export type CommentNoticeRequest = z.infer<typeof commentNoticeRequest>;

/** A text file of a snapshot. */
export const reviewFile = z.object({ path: z.string(), text: z.string() });
export type ReviewFile = z.infer<typeof reviewFile>;

/**
 * GET /api/review/:token/snapshot (no session needed): the latest published version as files.
 * The PDF and SyncTeX are at /api/review/:token/pdf and .../synctex when `pdf` and `synctex` say so.
 * 404 before the first publish.
 */
export const reviewSnapshotResponse = z.object({
  snapshot: z.object({
    id: z.string(),
    main: z.string().nullable(),
    pdf: z.boolean(),
    synctex: z.boolean(),
    createdAt: z.iso.datetime(),
  }),
  /** Text files by path, comment files left out. */
  files: z.array(reviewFile),
  /** Binary files by path; the review page lists them but does not serve them. */
  assets: z.array(
    z.object({
      path: z.string(),
      size: z.number().int().nonnegative(),
      type: z.string(),
    }),
  ),
});
export type ReviewSnapshotResponse = z.infer<typeof reviewSnapshotResponse>;

/** GET /api/review/:token/comments (no session needed): the project's comments now, oldest first. */
export const reviewCommentsResponse = z.object({ comments: z.array(projectComment) });
export type ReviewCommentsResponse = z.infer<typeof reviewCommentsResponse>;

/**
 * POST /api/review/:token/comments (commenter links): body. Signed-in reviewers comment under
 * their account's name; others give `name`, shown as unverified. Answers 201 with the comment.
 */
export const createReviewCommentRequest = z.object({
  file: z.string().min(1).max(1024),
  anchor: commentAnchor.nullable(),
  text: z.string().trim().min(1).max(10_000),
  category: commentCategory.default("note"),
  name: z.string().trim().min(1).max(80).optional(),
  replyTo: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,100}$/)
    .optional(),
});
export type CreateReviewCommentRequest = z.infer<typeof createReviewCommentRequest>;

// Compile service (phase 6, internal: only the API calls it). POST /jobs?main=<path>&engine=<engine>
// takes a tar of the project's files and answers with a tar: result.json first, then one entry
// per output file under outputs/<kind>. Nothing about a job is kept after the answer.

/** The engines latexmk may drive; anything else is refused. */
export const texEngine = z.enum(["pdflatex", "xelatex", "lualatex"]);
export type TexEngine = z.infer<typeof texEngine>;

export const compileStatus = z.enum(["success", "failure", "timeout"]);
export type CompileStatus = z.infer<typeof compileStatus>;

/** What a compile leaves in build/ that the editor uses: <stem>.pdf, .synctex.gz, .log, .blg. */
export const compileOutputKind = z.enum(["pdf", "synctex", "log", "blg"]);
export type CompileOutputKind = z.infer<typeof compileOutputKind>;

/** result.json in the compile service's answer. */
export const compileJobResult = z.object({
  status: compileStatus,
  engine: texEngine,
  durationMs: z.number().int().nonnegative(),
  /** latexmk's own output (stdout, then stderr), with job folder paths made project-relative. */
  output: z.string(),
  /** The output files that follow in the tar, in this order. */
  outputs: z.array(
    z.object({ kind: compileOutputKind, size: z.number().int().nonnegative() }),
  ),
  /**
   * The build files to send with the project's next job, as the gzipped tar "build" after the
   * outputs. Only after a compile that succeeded.
   */
  build: z.object({ size: z.number().int().nonnegative() }).optional(),
  /** The build files this job was sent could not be used, or broke it: don't send them again. */
  staleBuild: z.boolean().optional(),
});
export type CompileJobResult = z.infer<typeof compileJobResult>;

/** GET /health on the compile service. */
export const compileServiceHealth = z.object({
  status: z.literal("ok"),
  slots: z.number().int().positive(),
  free: z.number().int().nonnegative(),
  /** E.g. "TeX Live 2026". */
  texlive: z.string(),
});
export type CompileServiceHealth = z.infer<typeof compileServiceHealth>;

// Cloud compile (phase 6): the editor sends a manifest of the project's files by
// SHA-256, uploads those the server has not cached, and gets the outputs as links.
//   1. POST /api/compile with a CompileRequest.
//   2. 409 CompileFilesMissing: PUT each missing file's bytes to /api/compile/files/:hash
//      (201, or 200 when already cached; 400 hash_mismatch), then send step 1 again.
//   3. 200 CompileResponse once the job ran. The request stays open while it runs; dropping it
//      kills the job, and a newer compile from the same user answers this one 409 superseded.
//      With `Prefer: respond-async`, step 3 answers 202 CompileJob at once instead, so no request
//      outlasts a proxy's timeout (Bunny's is 60 s): GET /api/compile/jobs/:id?wait=25 answers 202
//      CompileJob while it waits or runs (after at most `wait` seconds, sooner when it changes), then
//      exactly what step 3 would have answered: 200 CompileResponse or the error. A job nobody asks
//      about for COMPILE_JOB_ABANDONED_SECONDS is stopped; DELETE /api/compile/jobs/:id stops it
//      (204); an unknown or expired job answers 404 not_found.
// Other answers: 413 project_too_large, 429 rate_limited and 503 compile_busy (both with
// Retry-After), 429 compile_limit once today's compile time is used (Retry-After: seconds to
// the next UTC day), 502 compile_unavailable, 404 compile_disabled when the server has no compile.

/** One file of the project to compile. Paths are project-relative and "/"-separated (projectPathProblem). */
export const compileFile = z.object({
  path: z.string(),
  hash: assetHash,
  size: z.number().int().nonnegative(),
});
export type CompileFile = z.infer<typeof compileFile>;

/** POST /api/compile: body. main is one of the files and ends in .tex. */
export const compileRequest = z.object({
  main: z.string(),
  engine: texEngine,
  files: z.array(compileFile),
  /**
   * Names the project, the same on every compile of it (the desktop app sends a hash of its
   * folder). With it, the server keeps the build files (.aux, .bbl and the like) for the next
   * compile, which is then much faster.
   */
  project: z.string().min(1).max(128).optional(),
});
export type CompileRequest = z.infer<typeof compileRequest>;

/** POST /api/projects/:id/compile: body. The server compiles the project's stored files. */
export const compileProjectRequest = z.object({
  main: z.string(),
  engine: texEngine,
});
export type CompileProjectRequest = z.infer<typeof compileProjectRequest>;

/** POST /api/projects/:id/compile: 409 when the document names assets the server doesn't have. */
export const compileAssetsMissing = errorResponse.extend({
  error: z.literal("assets_missing"),
  /** Project-relative paths whose bytes were never uploaded. */
  missing: z.array(z.string()),
});
export type CompileAssetsMissing = z.infer<typeof compileAssetsMissing>;

/** POST /api/compile: 409 when files are not in the user's compile cache. */
export const compileFilesMissing = errorResponse.extend({
  error: z.literal("files_missing"),
  /** Hashes to upload, each once. */
  missing: z.array(assetHash),
});
export type CompileFilesMissing = z.infer<typeof compileFilesMissing>;

/** PUT /api/compile/files/:hash: the cached file. */
export const compileFileInfo = z.object({
  hash: assetHash,
  size: z.number().int().nonnegative(),
});
export type CompileFileInfo = z.infer<typeof compileFileInfo>;

/** POST /api/compile: the finished job. status "failure" and "timeout" are answers too, with the log. */
export const compileResponse = z.object({
  id: z.string(),
  status: compileStatus,
  engine: texEngine,
  durationMs: z.number().int().nonnegative(),
  /** latexmk's own output, naming project-relative files. */
  output: z.string(),
  /**
   * Where to fetch each output (GET, same user, until expiresAt), to write as build/<stem>.pdf,
   * .synctex.gz, .log and .blg. Only the user's latest compile is kept.
   */
  outputs: z.array(
    z.object({
      kind: compileOutputKind,
      size: z.number().int().nonnegative(),
      url: z.url(),
    }),
  ),
  expiresAt: z.iso.datetime(),
  /**
   * The longest this compile could run on the caller's plan, and that plan: a `timeout` was
   * stopped there. Left out by servers from before the limits per plan.
   */
  limitSeconds: z.number().int().positive().optional(),
  plan: plan.optional(),
});
export type CompileResponse = z.infer<typeof compileResponse>;

/** 202 from POST /api/compile with `Prefer: respond-async`, and from GET /api/compile/jobs/:id until it ends. */
export const compileJob = z.object({
  job: z.string(),
  state: z.enum(["queued", "running"]),
  /** While queued: compiles ahead of this one in line. */
  ahead: z.number().int().nonnegative().nullable(),
  /** While running: when it started on a compile server. */
  startedAt: z.iso.datetime().nullable(),
  /** The longest it may run on the caller's plan, in seconds. Left out by older servers. */
  limitSeconds: z.number().int().positive().optional(),
});
export type CompileJob = z.infer<typeof compileJob>;

/** The longest GET /api/compile/jobs/:id?wait= waits: well under a proxy's response timeout. */
export const COMPILE_JOB_WAIT_SECONDS = 25;
/** A job nobody has asked about for this long is stopped: its editor is gone. */
export const COMPILE_JOB_ABANDONED_SECONDS = 60;

// Admin portal (/admin): accounts named in ADMIN_EMAILS see every account, its plan and usage.
// Browser sessions only, from a sign-in at most ADMIN_SIGN_IN_MAX_AGE_MS old (403 sign_in_again
// otherwise) that passed two-step verification or used a passkey (403 two_step_required);
// everyone else gets 404. Admins see account details and sizes, never project files.

/** An admin's browser session must come from a sign-in at most this old. */
export const ADMIN_SIGN_IN_MAX_AGE_MS = 12 * 60 * 60_000;

/** How an account signs in: a password or a provider. */
export const signInMethod = z.enum(["password", "google", "apple", "microsoft"]);
export type SignInMethod = z.infer<typeof signInMethod>;

/** GET /api/admin/session: the signed-in admin. */
export const adminSessionResponse = z.object({
  email: z.email(),
  /** When this browser session signed in; the portal closes ADMIN_SIGN_IN_MAX_AGE_MS later. */
  signedInAt: z.iso.datetime(),
});
export type AdminSessionResponse = z.infer<typeof adminSessionResponse>;

export const adminUserState = z.enum(["verified", "unverified", "suspended"]);
export type AdminUserState = z.infer<typeof adminUserState>;

export const adminUserSort = z.enum(["signed_up", "last_active", "storage"]);
export type AdminUserSort = z.infer<typeof adminUserSort>;

/** GET /api/admin/users: query. Every filter is optional; newest first by default. */
export const adminUsersQuery = z.object({
  /** Part of the email or name, without case. */
  q: z.string().trim().max(320).optional(),
  plan: plan.optional(),
  state: adminUserState.optional(),
  method: signInMethod.optional(),
  sort: adminUserSort.default("signed_up"),
  page: z.coerce.number().int().positive().default(1),
});
export type AdminUsersQuery = z.input<typeof adminUsersQuery>;

export const ADMIN_USERS_PAGE_SIZE = 50;

/** One account in the admin list. */
export const adminUserRow = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  plan,
  signInMethods: z.array(signInMethod),
  createdAt: z.iso.datetime(),
  /** The latest use of any of the account's sessions, to within a day; null with no session left. */
  lastActiveAt: z.iso.datetime().nullable(),
  storageBytes: z.number().int().nonnegative(),
  storageLimitBytes: z.number().int().positive(),
  /** Cloud compile time today (UTC). */
  compileSecondsToday: z.number().int().nonnegative(),
  suspended: z.boolean(),
});
export type AdminUserRow = z.infer<typeof adminUserRow>;

/** GET /api/admin/users */
export const adminUsersResponse = z.object({
  users: z.array(adminUserRow),
  /** Accounts matching the filters, across all pages. */
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type AdminUsersResponse = z.infer<typeof adminUsersResponse>;

/** GET /api/admin/users/:id: one account in full, without project contents. */
export const adminUserResponse = z.object({
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    createdAt: z.iso.datetime(),
    signInMethods: z.array(signInMethod),
    /** Two-step verification is on. */
    twoStep: z.boolean(),
    /** How many passkeys the account has. */
    passkeys: z.number().int().nonnegative(),
    /** The last time the account was used: a sign-in or a signed-in request. */
    lastActiveAt: z.iso.datetime(),
    /** When the account is deleted for two years without use; null when nothing is planned. */
    inactiveDeleteAt: z.iso.datetime().nullable(),
  }),
  plan,
  /** False when this server runs without billing: every account has Pro. */
  billing: z.boolean(),
  /** Null when the account is not suspended. */
  suspension: z
    .object({
      since: z.iso.datetime(),
      /** Null: until an admin lifts it. */
      until: z.iso.datetime().nullable(),
      reason: z.string(),
    })
    .nullable(),
  /** The running plan grant, if any. */
  grant: z
    .object({
      id: z.string(),
      plan: paidPlan,
      endsAt: z.iso.datetime(),
      note: z.string().nullable(),
      grantedBy: z.string(),
      createdAt: z.iso.datetime(),
    })
    .nullable(),
  /** The account is listed in ADMIN_EMAILS: it can't be suspended, signed out or deleted here. */
  admin: z.boolean(),
  /** The latest admin actions on this account, newest first. */
  history: z.array(z.lazy(() => adminActionEntry)),
  /** Latest first. */
  subscriptions: z.array(
    z.object({
      id: z.string(),
      plan: paidPlan,
      /** On Plus's student price. */
      student: z.boolean(),
      interval: billingInterval.nullable(),
      status: subscriptionStatus,
      /** Student price: the university or college given at checkout. */
      institution: z.string().nullable(),
      renewsAt: z.iso.datetime().nullable(),
      endsAt: z.iso.datetime().nullable(),
      trialEndsAt: z.iso.datetime().nullable(),
      testMode: z.boolean(),
      createdAt: z.iso.datetime(),
      /** The subscription that decides the plan. */
      deciding: z.boolean(),
      /** Who bills it: Stripe, or a phone app through Apple or Google. */
      source: billingSource.default("stripe"),
      /** The phone app that sold a store subscription. */
      app: storeApp.nullable().default(null),
      /** The customer in the Stripe dashboard; null for a store subscription. */
      stripeUrl: z.url().nullable(),
    }),
  ),
  usage: z.object({
    storage: z.object({
      usedBytes: z.number().int().nonnegative(),
      limitBytes: z.number().int().positive(),
    }),
    compile: z.object({
      /** The plan's allowance per period; admins see the minutes. On Pro, the fair-use limit. */
      limitSeconds: z.number().int().positive(),
      /** What limitSeconds counts over. Left out by older servers, which count per day. */
      period: compilePeriod.optional(),
      /** Used in the current period. Left out by older servers. */
      usedSeconds: z.number().int().nonnegative().optional(),
      /** The last 30 UTC days, oldest first, days without compiles included. */
      days: z.array(
        z.object({
          day: z.iso.date(),
          seconds: z.number().int().nonnegative(),
          compiles: z.number().int().nonnegative(),
          /** Compiles stopped at the plan's limit per compile. Left out by older servers. */
          limitHits: z.number().int().nonnegative().optional(),
        }),
      ),
    }),
    reviewLinks: z.object({
      count: z.number().int().nonnegative(),
      limit: z.number().int().positive().nullable(),
    }),
    /** AI on Scholarkit's models this UTC month. */
    assistant: z.object({
      /** The plan's monthly AI budget in euros at list price; 0 on Free. */
      limitEur: z.number().nonnegative(),
      /** What the month's AI cost, in euros at list price. */
      usedEur: z.number().nonnegative(),
      /** Share used, 0 to 100; null on Free. */
      usedPercent: z.number().int().min(0).max(100).nullable(),
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      turns: z.number().int().nonnegative(),
      /** AI jobs per app, e.g. { polemic: 12, rapport: 2 }. */
      apps: z.record(z.string(), z.number().int().nonnegative()),
    }),
    /** The assistant, paper search and lookups per day, the last 30 UTC days, oldest first. */
    api: z.object({
      days: z.array(
        z.object({
          day: z.iso.date(),
          inputTokens: z.number().int().nonnegative(),
          outputTokens: z.number().int().nonnegative(),
          searchesDetails: z.number().int().nonnegative(),
          searchesTitles: z.number().int().nonnegative(),
          searchesOwnKey: z.number().int().nonnegative(),
          lookups: z.number().int().nonnegative(),
        }),
      ),
      /** OpenAlex credits ($0.0001 each) these 30 days cost on Scholarkit's key. */
      openalexCredits: z.number().int().nonnegative(),
      /** The last four characters of the account's own OpenAlex key, or null without one. */
      ownOpenAlexKey: z.string().nullable(),
    }),
  }),
  /**
   * Projects the account owns, most recently changed first. Without their names: what someone
   * calls a project is part of their work, and the admin pages never show that.
   */
  projects: z.array(
    z.object({
      id: z.string(),
      app: projectApp,
      source: projectSource,
      sizeBytes: z.number().int().nonnegative(),
      /** People invited besides the owner. */
      members: z.number().int().nonnegative(),
      /** Unexpired review links. */
      reviewLinks: z.number().int().nonnegative(),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
    }),
  ),
  /** Other people's projects the account was invited to. */
  memberOf: z.number().int().nonnegative(),
  /** Unexpired sessions, most recently used first. No IP addresses. */
  sessions: z.array(
    z.object({
      id: z.string(),
      client: z.enum(["browser", "desktop"]),
      deviceName: z.string().nullable(),
      app: signInApp.nullable(),
      /** The Binder Clipper's session, in the browser deviceName names. */
      extension: z.boolean().optional(),
      userAgent: z.string().nullable(),
      createdAt: z.iso.datetime(),
      lastActiveAt: z.iso.datetime(),
      expiresAt: z.iso.datetime(),
    }),
  ),
});
export type AdminUserResponse = z.infer<typeof adminUserResponse>;

// Admin actions: POST /api/admin/users/:id/<action> (admin browser session, same Origin). Each
// one is written to the audit log; 204 when done. Admin accounts can't be suspended, signed out
// or deleted (409 admin_account).

export const adminActionName = z.enum([
  "suspend",
  "unsuspend",
  "sign_out",
  "resend_verification",
  "send_password_reset",
  "mark_verified",
  "grant_plan",
  "end_grant",
  "turn_off_two_step",
  "delete",
  /** Downloaded the release news list; names no account. */
  "export_news_list",
  /** Took a site, template or review link down after a report. */
  "take_down",
  "lift_take_down",
  "dismiss_reports",
  /** Looked at a site closed with a password or a list, after a report about it. */
  "open_closed_site",
  /** The monthly release news: a test to the admin, handed to Brevo, taken back. */
  "test_release_news",
  "schedule_release_news",
  "unschedule_release_news",
  /** Admin → Store review: the review account got its sample back and a new password. */
  "reset_review_account",
  /** Admin → Agreements: one signed on paper put in, one ended. */
  "add_agreement",
  "end_agreement",
  /** Admin → Email: urgent emails through Brevo, or through Scaleway again. */
  "mail_via_brevo_on",
  "mail_via_brevo_off",
  /** Admin → Features: who sees a feature, and who is a tester. */
  "set_feature",
  "add_tester",
  "remove_tester",
  /** Admin → Custom domains: made a Bunny zone. */
  "add_domain_zone",
  /** Admin → News posts, and an admin's AI app, which only drafts. */
  "create_news_post",
  "draft_news_post",
  "update_news_post",
  "publish_news_post",
  "schedule_news_post",
  "unpublish_news_post",
  "delete_news_post",
]);
export type AdminActionName = z.infer<typeof adminActionName>;

/** POST …/suspend: ends every session and pauses the account's review links until lifted or `until`. */
export const suspendRequest = z.object({
  reason: z.string().trim().min(1, "Give a reason").max(500),
  /** Unset or null: until an admin lifts it. */
  until: z.iso.datetime().nullish(),
});
export type SuspendRequest = z.infer<typeof suspendRequest>;

/** POST …/grant-plan: Plus or Pro without Stripe until the end of `endsOn` (UTC). Replaces a running grant. */
export const grantPlanRequest = z.object({
  plan: paidPlan,
  endsOn: z.iso.date(),
  note: z.string().trim().max(500).optional(),
});
export type GrantPlanRequest = z.infer<typeof grantPlanRequest>;

/** POST …/delete: the account's email, typed to confirm. */
export const adminDeleteRequest = z.object({ email: z.string().min(1).max(320) });
export type AdminDeleteRequest = z.infer<typeof adminDeleteRequest>;

/** One row of the audit log. */
export const adminActionEntry = z.object({
  id: z.string(),
  createdAt: z.iso.datetime(),
  adminEmail: z.string(),
  action: adminActionName,
  targetUserId: z.string().nullable(),
  /** Null once the account was deleted. */
  targetEmail: z.string().nullable(),
  details: z.record(z.string(), z.string().nullable()).nullable(),
});
export type AdminActionEntry = z.infer<typeof adminActionEntry>;

/** GET /api/admin/audit?page=: newest first, 50 a page. */
export const adminAuditResponse = z.object({
  entries: z.array(adminActionEntry),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type AdminAuditResponse = z.infer<typeof adminAuditResponse>;

/** A number now and a week earlier, for the Insights page's top row. */
export const insightsTotal = z.object({
  value: z.number(),
  previous: z.number(),
});
export type InsightsTotal = z.infer<typeof insightsTotal>;

/** One line or stack of a weekly chart: a name (app, method) and a count per week. */
export const insightsSeries = z.object({
  name: z.string(),
  counts: z.array(z.number().nonnegative()),
});
export type InsightsSeries = z.infer<typeof insightsSeries>;

export const INSIGHTS_WEEKS = [4, 12, 52] as const;

/** GET /api/admin/insights?weeks=4|12|52: the product statistics, counts only. */
export const adminInsightsResponse = z.object({
  weeks: z.number().int().positive(),
  /** The Monday (UTC) each week of the charts starts on, oldest first; the last week is this one. */
  weekStarts: z.array(z.string()),
  totals: z.object({
    accounts: insightsTotal,
    weeklyActive: insightsTotal,
    newAccounts: insightsTotal,
    /** Share (0 to 1) of the accounts made 7 to 35 days ago that activated in an app within 7 days. */
    activation: insightsTotal,
    /** Null while billing is off. */
    paying: insightsTotal.nullable(),
  }),
  /** By sign-in method. */
  signUps: z.array(insightsSeries),
  /** By the ?ref= of the link they came from; "" for none. */
  signUpSources: z.array(insightsSeries),
  /** Sign-ups turned away, by reason: "throwaway", "challenge" or "emails". */
  signUpsRefused: z.array(insightsSeries),
  /** Accounts active in each week, by app. */
  weeklyActive: z.array(insightsSeries),
  /** By app. */
  projectsCreated: z.array(insightsSeries),
  planChanges: z.object({
    upgrades: z.array(z.number().nonnegative()),
    cancellations: z.array(z.number().nonnegative()),
  }),
  /** The last eight weekly sign-up cohorts, oldest first. */
  retention: z.array(
    z.object({
      weekStart: z.string(),
      size: z.number().int().nonnegative(),
      /** Share active again in week 1 to 8 after signing up; null for weeks still to come. */
      shares: z.array(z.number().nullable()),
    }),
  ),
  /** Rate your experience: ratings per week, by rating (bad, good, great), all apps together. */
  ratings: z.array(insightsSeries),
  /**
   * From sign-up to paid: the last eight weekly sign-up cohorts, this week last. Activated: in an
   * app within 7 days of signing up. Back in week 2: active in the week after the sign-up week,
   * null until it starts. Paying: with a paid plan now; null while billing is off.
   */
  funnel: z.array(
    z.object({
      weekStart: z.string(),
      signUps: z.number().int().nonnegative(),
      activated: z.number().int().nonnegative(),
      backInWeek2: z.number().int().nonnegative().nullable(),
      paying: z.number().int().nonnegative().nullable(),
    }),
  ),
  /**
   * Activation per app: accounts that first used the app 7 to 35 days ago, how many took its
   * first real step within 7 days, and the median time it took (null with none).
   */
  activationByApp: z.array(
    z.object({
      app: feedbackApp,
      started: z.number().int().nonnegative(),
      activated: z.number().int().nonnegative(),
      medianMinutes: z.number().nonnegative().nullable(),
    }),
  ),
  /** Update checks per day over the last 7 full days, by app, version and system. */
  updateChecks: z.array(
    z.object({
      app: z.string(),
      version: z.string(),
      os: z.string(),
      perDay: z.number().nonnegative(),
    }),
  ),
});
export type AdminInsightsResponse = z.infer<typeof adminInsightsResponse>;

/** Bad, Good and Great of one app, on the admin Feedback tab. */
export const adminFeedbackSummary = z.object({
  app: feedbackApp,
  bad: z.number().int().nonnegative(),
  good: z.number().int().nonnegative(),
  great: z.number().int().nonnegative(),
});
export type AdminFeedbackSummary = z.infer<typeof adminFeedbackSummary>;

/** One rating on the admin Feedback tab. */
export const adminFeedbackEntry = z.object({
  id: z.string(),
  at: z.string(),
  app: feedbackApp,
  /** "web" or "desktop". */
  client: z.string(),
  version: z.string(),
  plan: z.string(),
  rating: feedbackRating,
  source: feedbackSource,
  message: z.string(),
  mayReply: z.boolean(),
  user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
});
export type AdminFeedbackEntry = z.infer<typeof adminFeedbackEntry>;

/** How far back the Feedback tab's summary counts. */
export const ADMIN_FEEDBACK_SUMMARY_DAYS = 90;

/**
 * GET /api/admin/feedback?app=&rating=&messages=1&page=: ratings newest first (a closed card is
 * no rating), and the counts per app over the last ADMIN_FEEDBACK_SUMMARY_DAYS days.
 */
export const adminFeedbackResponse = z.object({
  summary: z.array(adminFeedbackSummary),
  entries: z.array(adminFeedbackEntry),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type AdminFeedbackResponse = z.infer<typeof adminFeedbackResponse>;

export const ADMIN_USAGE_RANGES = ["7d", "30d", "12m"] as const;
export const adminUsageRange = z.enum(ADMIN_USAGE_RANGES);
export type AdminUsageRange = z.infer<typeof adminUsageRange>;

/** One account on the Usage page's list of accounts using the most. */
export const adminUsageAccount = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  plan,
  assistantTokens: z.number().int().nonnegative(),
  /** Share of this month's AI budget used, 0 to 100; null on Free. */
  assistantPercent: z.number().int().min(0).max(100).nullable(),
  searches: z.number().int().nonnegative(),
  lookups: z.number().int().nonnegative(),
  openalexCredits: z.number().int().nonnegative(),
  /** AI in the range, in euros at list price. */
  aiCostEur: z.number().nonnegative(),
});
export type AdminUsageAccount = z.infer<typeof adminUsageAccount>;

/**
 * GET /api/admin/usage?range=7d|30d|12m: what the assistant, OpenAlex and the lookups cost us, in
 * total and for the accounts using the most. Per day, or per week (from Monday) over 12 months.
 */
export const adminUsageResponse = z.object({
  range: adminUsageRange,
  /** "day" or "week": what one bar of the charts is. */
  period: z.enum(["day", "week"]),
  /** The day each bar starts, oldest first; the last one is today or this week. */
  periods: z.array(z.iso.date()),
  /** The assistant's model and its list prices in euros per million tokens. */
  assistantModel: z.string(),
  assistantPrice: z.object({
    input: z.number().nonnegative(),
    cached: z.number().nonnegative(),
    output: z.number().nonnegative(),
  }),
  totals: z.object({
    /** Every AI job on our models: chat turns, OCR, search by meaning and transcription. */
    assistant: z.object({
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      turns: z.number().int().nonnegative(),
      /** At list price, in euros. */
      costEur: z.number().nonnegative(),
      /** What AI cost in the range just before, for "+12% on the 30 days before". */
      previousCostEur: z.number().nonnegative(),
    }),
    openalex: z.object({
      calls: z.number().int().nonnegative(),
      /** Calls for paper search; the rest were works looked up by DOI, PubMed or OpenAlex ID. */
      searchCalls: z.number().int().nonnegative(),
      credits: z.number().int().nonnegative(),
      costUsd: z.number().nonnegative(),
      /** Searches and lookups that could have gone to OpenAlex, answered from our cache. */
      savedByCache: z.number().int().nonnegative(),
    }),
    searches: z.number().int().nonnegative(),
    lookups: z.number().int().nonnegative(),
  }),
  /** What OpenAlex says our key used today, from the hourly check; null before the first one. */
  openalexToday: z
    .object({
      usedUsd: z.number().nonnegative(),
      budgetUsd: z.number().nonnegative(),
    })
    .nullable(),
  /** AI cost in euros by app (polemic, binder, cursive, waypoint, primer, rapport, other). */
  aiCost: z.array(insightsSeries),
  /** OpenAlex calls on our key: search, lookup. */
  openalexCalls: z.array(insightsSeries),
  /** Lookups by kind: doi, pubmed, arxiv, isbn, openalex, open_access. */
  lookups: z.array(insightsSeries),
  /** Paper searches: titles, details, own_key. */
  searches: z.array(insightsSeries),
  /** The accounts using the most in the range, by AI cost, then OpenAlex credits, at most 50. */
  accounts: z.array(adminUsageAccount),
});
export type AdminUsageResponse = z.infer<typeof adminUsageResponse>;

/**
 * The backup jobs that report to the API (docs/scaleway.md, "Backups"): the database's WAL
 * archive, its nightly backup and weekly restore check, the nightly copy of the files bucket to
 * the backup region, its weekly check, the control server's weekly snapshot, and the restore drill
 * done by hand every three months.
 */
export const backupJob = z.enum([
  "database_changes",
  "database_backup",
  "restore_check",
  "files_copy",
  "files_check",
  "control_snapshot",
  "restore_drill",
]);
export type BackupJob = z.infer<typeof backupJob>;

/** Each backup job's name on the Backups tab and in the alert emails. */
export const BACKUP_JOB_NAMES: Record<BackupJob, string> = {
  database_changes: "Database changes",
  database_backup: "Database backup",
  restore_check: "Restore check",
  files_copy: "Files copy",
  files_check: "Files check",
  control_snapshot: "Control server snapshot",
  restore_drill: "Restore drill",
};

/** A database backup kept in the bucket, as pgBackRest lists it. */
export const backupPoint = z.object({
  type: z.enum(["full", "diff", "incr"]),
  /** When the backup finished: the database can be restored to any minute after the oldest one. */
  at: z.iso.datetime(),
});
export type BackupPoint = z.infer<typeof backupPoint>;

/**
 * POST /api/admin/backups/report, with BACKUP_REPORT_TOKEN as a bearer token: a job says how its
 * run went. `detail` is one line for the Backups tab and the alert email.
 */
export const backupReportRequest = z.object({
  job: backupJob,
  ok: z.boolean(),
  detail: z.string().trim().max(500).default(""),
  /** database_backup: the backups the bucket holds after this one. */
  backups: z.array(backupPoint).max(200).optional(),
  /** files_copy and files_check: the files in the backup, and their bytes. */
  files: z.number().int().nonnegative().optional(),
  bytes: z.number().int().nonnegative().optional(),
});
export type BackupReportRequest = z.input<typeof backupReportRequest>;

export const backupJobState = z.enum([
  /** The last run went well and the next one isn't late. */
  "ok",
  /** The last run failed. */
  "failed",
  /** No run for half an interval past its time. */
  "late",
  /** Never reported, and not late yet. */
  "waiting",
]);
export type BackupJobState = z.infer<typeof backupJobState>;

export const adminBackupJob = z.object({
  job: backupJob,
  state: backupJobState,
  /** How often it runs, in hours. */
  everyHours: z.number().positive(),
  lastRunAt: z.iso.datetime().nullable(),
  lastSuccessAt: z.iso.datetime().nullable(),
  /** Failed runs in a row, newest first, ending at the last success. */
  failedRuns: z.number().int().nonnegative(),
  detail: z.string(),
});
export type AdminBackupJob = z.infer<typeof adminBackupJob>;

/** GET /api/admin/backups: what each backup job last reported, for the Backups tab. */
export const adminBackupsResponse = z.object({
  /** The server's time when it answered, which the ages on the tab count from. */
  now: z.iso.datetime(),
  /** Off while BACKUP_REPORT_TOKEN is unset: nothing reports and no alerts go out. */
  reporting: z.boolean(),
  jobs: z.array(adminBackupJob),
  /** The database backups the bucket holds, oldest first, from the last database_backup report. */
  backups: z.array(backupPoint),
  /** The files in the backup region and their bytes, from the last successful files_copy. */
  files: z.number().int().nonnegative().nullable(),
  bytes: z.number().int().nonnegative().nullable(),
  /** Deleted data is gone from every backup within this many days (the privacy policy's promise). */
  limitDays: z.number().int().positive(),
  /** Days a backup that pgBackRest removed stays recoverable in the bucket. */
  protectedDays: z.number().int().nonnegative(),
});
export type AdminBackupsResponse = z.infer<typeof adminBackupsResponse>;

/**
 * Admin → Email (GET /api/admin/mail): how account emails go out. `viaBrevo` is the switch for a
 * Scaleway TEM incident; `slowAt` the last time an urgent email went through Brevo by itself.
 */
export const adminMailResponse = z.object({
  transport: z.enum(["console", "smtp", "scaleway"]),
  /** MAIL_BACKUP=brevo: Brevo is set up as the backup sender. */
  backup: z.boolean(),
  delaySeconds: z.number().int().positive(),
  viaBrevo: z.boolean(),
  switchedAt: z.string().nullable(),
  switchedBy: z.string().nullable(),
  slowAt: z.string().nullable(),
  slowReason: z.string().nullable(),
});
export type AdminMailResponse = z.infer<typeof adminMailResponse>;

/**
 * GET /api/features: the features this person sees that aren't for everyone yet
 * (packages/features). Signed out too. The apps ask once, as they start.
 */
export const featuresResponse = z.object({ shown: z.array(z.string()) });
export type FeaturesResponse = z.infer<typeof featuresResponse>;

/** Nobody, the testers and admins, or everyone. */
export const featureState = z.enum(["hidden", "testers", "everyone"]);
export type FeatureState = z.infer<typeof featureState>;

/** Admin → Features (GET /api/admin/features): who sees each new feature, and the testers. */
export const adminFeaturesResponse = z.object({
  features: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      about: z.string(),
      /** The app whose icon stands beside it. */
      app: z.enum(["binder", "cursive", "formula", "chart", "molecule", "primer"]),
      state: featureState,
      /** Null when nobody changed it yet. */
      changedAt: z.iso.datetime().nullable(),
      /** The feature it can't do without: it is never shown further than that one. */
      needs: z
        .object({ id: z.string(), name: z.string(), state: featureState })
        .nullable(),
      /** Shown to everyone for so long that its flag can come out of the code. */
      settled: z.boolean(),
    }),
  ),
  testers: z.array(z.object({ userId: z.string(), email: z.string() })),
});
export type AdminFeaturesResponse = z.infer<typeof adminFeaturesResponse>;

/** PUT /api/admin/features/:id. */
export const setFeatureRequest = z.object({ state: featureState });
export type SetFeatureRequest = z.infer<typeof setFeatureRequest>;

/** POST /api/admin/testers: the email address of an account. */
export const addTesterRequest = z.object({
  email: z.string().trim().min(1).max(320),
});
export type AddTesterRequest = z.infer<typeof addTesterRequest>;

/** The projects a store review account holds after a reset: one in Waypoint, Binder and Cursive. */
export const REVIEW_SAMPLES = 3;

/**
 * Admin → Store review (GET /api/admin/review-account): the accounts Apple and Google sign in with
 * to review the phone apps. The one on Free is there to try the in-app purchases; the one on Pro
 * is for Google, whose reviewers can't always buy.
 */
export const reviewAccountPlan = z.enum(["free", "pro"]);
export type ReviewAccountPlan = z.infer<typeof reviewAccountPlan>;

export const adminReviewAccount = z.object({
  /** Which of the two it is: the plan a reset puts it on. */
  account: reviewAccountPlan,
  email: z.string(),
  /** False until the first reset makes it. */
  exists: z.boolean(),
  /** The plan it is on now. */
  plan: plan,
  /** Its projects in all apps; REVIEW_SAMPLES after a reset. */
  projects: z.number().int().nonnegative(),
  twoStep: z.boolean(),
  lastResetAt: z.string().nullable(),
  lastResetBy: z.string().nullable(),
});
export type AdminReviewAccount = z.infer<typeof adminReviewAccount>;

export const adminReviewAccountsResponse = z.object({
  accounts: z.array(adminReviewAccount),
});
export type AdminReviewAccountsResponse = z.infer<typeof adminReviewAccountsResponse>;

export const adminReviewResetRequest = z.object({ account: reviewAccountPlan });
export type AdminReviewResetRequest = z.infer<typeof adminReviewResetRequest>;

/** POST /api/admin/review-account/reset: the new password, shown once. */
export const adminReviewResetResponse = z.object({
  email: z.string(),
  password: z.string(),
});
export type AdminReviewResetResponse = z.infer<typeof adminReviewResetResponse>;

/**
 * Admin → Custom domains (GET /api/admin/domains): the Bunny zones and the places in each.
 * POST /api/admin/domains/zones makes the next zone and answers the same.
 */
export const adminDomainsResponse = z.object({
  /** Whether Bunny takes the server's key; null without a key, or when Bunny didn't answer. */
  keyWorks: z.boolean().nullable(),
  zones: z.array(
    z.object({
      /** Bunny's pull zone ID. */
      id: z.string(),
      /** The name its domains' addresses are below: d1.scholark.it. */
      name: z.string(),
      used: z.number().int().nonnegative(),
    }),
  ),
  perZone: z.number().int().positive(),
  /** Settings the server needs before it can use Bunny for this. */
  missing: z.array(z.string()),
});
export type AdminDomainsResponse = z.infer<typeof adminDomainsResponse>;

/** PUT /api/admin/mail: turns the switch on or off. */
export const adminMailRequest = z.object({ viaBrevo: z.boolean() });
export type AdminMailRequest = z.infer<typeof adminMailRequest>;

export * from "./paths.js";
export * from "./project-files.js";
export * from "./primer-quizzes.js";
export * from "./quiz-subjects.js";
export * from "./worked-diagrams.js";
export * from "./worked-questions.js";
export * from "./worked-solutions.js";
export * from "./agreements.js";
export * from "./primer-assignments.js";
export * from "./primer-classes.js";
export * from "./course-span.js";
export * from "./courses.js";
export * from "./email-domains.js";
export * from "./site-access.js";
export * from "./site-address.js";
export * from "./students.js";

// ---------- Lookups ----------

/**
 * What GET /api/lookup/work looks a work up by: a DOI (Crossref, then DataCite), an ISBN
 * (Open Library), an arXiv ID (DataCite, by the DOI arXiv gives every preprint) or a PubMed ID
 * (PubMed; `PMC…` for PubMed Central). The apps never ask those services themselves.
 */
export const lookupKind = z.enum(["doi", "isbn", "arxiv", "pubmed", "openalex"]);
export type LookupKind = z.infer<typeof lookupKind>;

export const LOOKUP_IDS: Record<LookupKind, RegExp> = {
  doi: /^10\.\d{4,9}\/[!-~]{1,200}$/,
  isbn: /^(?:\d{9}[\dX]|97[89]\d{10})$/,
  arxiv: /^(?:\d{4}\.\d{4,5}|[a-z]+(?:-[a-z]+)?(?:\.[A-Z]{2})?\/\d{7})$/,
  pubmed: /^(?:\d{1,9}|PMC\d{1,9})$/,
  /** A work's OpenAlex ID, as paper search gives it: needs OPENALEX_API_KEY. */
  openalex: /^W\d{1,12}$/,
};

/** GET /api/lookup/work?kind=…&id=… */
export const lookupWorkQuery = z.object({
  kind: lookupKind,
  id: z.string().min(1).max(220),
});
export type LookupWorkQuery = z.infer<typeof lookupWorkQuery>;

/** A work as a lookup found it, the fields the apps' references have; empty when unknown. */
export const lookedUpWork = z.object({
  type: z.enum([
    "article",
    "book",
    "chapter",
    "conference",
    "thesis",
    "report",
    "webpage",
    "other",
  ]),
  /** Names as "Family, Given"; an organization as its name. */
  author: z.array(z.string()),
  editor: z.array(z.string()),
  title: z.string(),
  year: z.string(),
  /** The journal, the book a chapter is in, the proceedings, or "arXiv". */
  container: z.string(),
  publisher: z.string(),
  place: z.string(),
  volume: z.string(),
  issue: z.string(),
  pages: z.string(),
  doi: z.string(),
  url: z.string(),
  isbn: z.string(),
  /** The arXiv ID, without its version. */
  arxiv: z.string(),
  /** The PubMed ID. */
  pmid: z.string(),
  /**
   * What its passages are numbered by whatever the edition, as `@scholarkit/passages` names it
   * (`stephanus`), or `pages` when its reader wants its page numbers. Only works from a binder
   * have it, and only those with such a numbering.
   */
  numbering: z.string().optional(),
  /** What citations of a passage call it: `Rep.` */
  shorthand: z.string().optional(),
});
export type LookedUpWork = z.infer<typeof lookedUpWork>;

/** GET /api/lookup/work: 404 not_found when the source knows no such work. */
export const lookupWorkResponse = z.object({ work: lookedUpWork });
export type LookupWorkResponse = z.infer<typeof lookupWorkResponse>;

/** GET /api/lookup/open-access?doi=…: free PDFs of the work with this DOI, as Unpaywall knows them. */
export const openAccessQuery = z.object({ doi: z.string().min(1).max(220) });
export type OpenAccessQuery = z.infer<typeof openAccessQuery>;

/** Links to free PDFs, best first; empty when Unpaywall knows none or doesn't know the DOI. */
export const openAccessResponse = z.object({ pdfs: z.array(z.string()) });
export type OpenAccessResponse = z.infer<typeof openAccessResponse>;

/**
 * POST /api/lookup/notices: retractions and expressions of concern, from the server's copy of
 * Retraction Watch's database. The app sends only the first characters of the SHA-256 of each
 * paper's key (`doi:` or `pmid:` and the ID in lower case). Many papers share them, so the server
 * can't tell which ones someone has; the app picks its own from the answer.
 */
export const NOTICE_PREFIX = 4;
export const NOTICE_PREFIXES = 2000;
export const noticesRequest = z.object({
  prefixes: z
    .array(z.string().regex(new RegExp(`^[0-9a-f]{${NOTICE_PREFIX}}$`)))
    .min(1)
    .max(NOTICE_PREFIXES),
});
export type NoticesRequest = z.infer<typeof noticesRequest>;

export const paperNotice = z.object({
  /** `doi:10.1073/pnas.1209746109` or `pmid:22927408`. */
  key: z.string(),
  kind: z.enum(["retracted", "concern"]),
  /** The day of the notice, `YYYY-MM-DD`; empty when unknown. */
  date: z.string(),
  /** In Retraction Watch's words, in English. */
  reasons: z.array(z.string()),
  /** Where the notice can be read; empty when it has no address. */
  notice: z.string(),
});
export type PaperNotice = z.infer<typeof paperNotice>;

/** `current`: when the copy was last the same as the source, in ISO 8601. */
export const noticesResponse = z.object({
  notices: z.array(paperNotice),
  current: z.string(),
});
export type NoticesResponse = z.infer<typeof noticesResponse>;

/**
 * POST /api/lookup/references: for references without a DOI, the work that has the same title,
 * first author and year; for preprints, the version published since. A few at a time, as the
 * sources take seconds each. Nothing is kept with the account.
 */
export const REFERENCES_AT_ONCE = 4;
export const referencesRequest = z.object({
  works: z
    .array(
      z.object({
        /** The app's own name for the reference, given back in the answer. */
        id: z.string().min(1).max(300),
        ask: z.enum(["doi", "published"]),
        /** What it is, so that a review of a book isn't taken for the book. */
        type: z.enum(["article", "book", "chapter"]).optional(),
        title: z.string().trim().min(1).max(500),
        /** The first author's family name, or an organization's name; empty when there is none. */
        author: z.string().trim().max(200),
        year: z.string().trim().max(20),
        container: z.string().trim().max(500).optional(),
        /** The preprint's DOI; for arXiv, `10.48550/arXiv.` and its ID. */
        doi: z.string().trim().max(220).optional(),
      }),
    )
    .min(1)
    .max(REFERENCES_AT_ONCE),
});
export type ReferencesRequest = z.infer<typeof referencesRequest>;

export const referencesResponse = z.object({
  works: z.array(
    z.object({
      id: z.string(),
      /** The one work that matches; null when there is none, or more than one. */
      work: lookedUpWork.nullable(),
      /** The source didn't answer for this one. */
      failed: z.boolean(),
    }),
  ),
});
export type ReferencesResponse = z.infer<typeof referencesResponse>;

/** Places by name, for Binder's map: GET /api/lookup/place?q=…&lang=…. */
export const PLACE_LANGUAGES = ["en", "nl", "de", "fr", "es"] as const;
export type PlaceLanguage = (typeof PLACE_LANGUAGES)[number];
export const placeLookupQuery = z.object({
  q: z.string().trim().min(2).max(120),
  lang: z.enum(PLACE_LANGUAGES).default("en"),
});
export type PlaceLookupQuery = z.infer<typeof placeLookupQuery>;

/** A place found: a Wikidata item (`Q…`) or a World Historical Gazetteer place (`whg:…`). */
export const lookedUpPlace = z.object({
  id: z.string(),
  source: z.enum(["wikidata", "whg"]),
  name: z.string(),
  description: z.string(),
  /** Null when the source knows no location for it. */
  lat: z.number().nullable(),
  lon: z.number().nullable(),
  url: z.string(),
});
export type LookedUpPlace = z.infer<typeof lookedUpPlace>;

/** Up to six places, those with a location first. */
export const placeLookupResponse = z.object({ places: z.array(lookedUpPlace) });
export type PlaceLookupResponse = z.infer<typeof placeLookupResponse>;

/** A molecule by its name, for Molecule: GET /api/lookup/molecule?name=…. */
export const moleculeLookupQuery = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(300)
    .regex(/^\P{Cc}+$/u),
});
export const moleculeLookupResponse = z.object({
  /** Null when nobody knows the name. */
  molecule: z.object({ smiles: z.string(), name: z.string() }).nullable(),
});
export type MoleculeLookupResponse = z.infer<typeof moleculeLookupResponse>;

/**
 * The names of a molecule: POST /api/lookup/molecule-names. It sends the structure to PubChem, so
 * the apps only ask when someone clicks for it.
 */
export const moleculeNamesRequest = z.object({
  smiles: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .regex(/^[!-~]+$/),
});
export const moleculeNamesResponse = z.object({
  /** Null when PubChem doesn't have it. */
  names: z
    .object({
      title: z.string().nullable(),
      systematic: z.string().nullable(),
      others: z.array(z.string()),
      link: z.string().nullable(),
    })
    .nullable(),
});
export type MoleculeNamesResponse = z.infer<typeof moleculeNamesResponse>;

// ---------- The Binder Clipper ----------

/**
 * The Binder Clipper, Binder's browser extension (`apps/binder/clipper`), saves web pages, papers
 * and the highlights made on them straight into a binder of the account, with a bearer token from
 * the desktop sign-in (`extension: true`). Its routes are under /api/clipper/.
 */

/** The highlight categories, as Binder writes them in the highlights file. */
export const clipCategory = z.enum([
  "claim",
  "definition",
  "method",
  "finding",
  "quote",
]);
export type ClipCategory = z.infer<typeof clipCategory>;

export const clipHighlight = z.object({
  /** The highlight's id in the page, unique per page. */
  id: z.string().regex(/^[A-Za-z0-9]{1,16}$/),
  category: clipCategory,
  /** The highlighted text, on one line. */
  text: z.string().min(1).max(2000),
});
export type ClipHighlight = z.infer<typeof clipHighlight>;

/** The largest kept page a clip carries, in characters. */
export const CLIP_MAX_HTML = 4_000_000;
/** The longest note a clip adds, in characters. */
export const CLIP_MAX_NOTE = 20_000;

/** A web address a clip may carry: http or https, nothing else. */
export const clipUrl = z
  .string()
  .max(4096)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Only web addresses can be clipped.");

/** A binder's id: a project id (128 random bits, base64url). */
export const binderId = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

/** The statuses a clip may start in. */
export const clipStatus = z.enum(["inbox", "to-read"]);
export type ClipStatus = z.infer<typeof clipStatus>;

/**
 * A clip's PDF: one the extension uploaded first (PUT /api/projects/:id/assets/:hash), or a link
 * the server fetches, such as a free copy Unpaywall knows (GET /api/lookup/open-access).
 */
export const clipPdf = z.union([
  z.object({ hash: assetHash, size: z.number().int().positive() }),
  z.object({ url: clipUrl }),
]);
export type ClipPdf = z.infer<typeof clipPdf>;

/** POST /api/clipper/clips: a page or a paper to save in a binder. */
export const clipRequest = z.object({
  binder: binderId,
  /** The page's address, as the tab ended up at it. */
  url: clipUrl,
  /** The page's title. */
  title: z.string().max(300),
  /** The page's byline, when it has one. */
  author: z.string().max(300).optional(),
  /** A paper: its details, as GET /api/lookup/work found them or the page gave them. */
  work: lookedUpWork.optional(),
  /** The page's article, as Binder keeps a web page (apps/binder/docs/format.md). */
  kept: z.string().max(CLIP_MAX_HTML).optional(),
  pdf: clipPdf.optional(),
  /** The highlights made on the page so far. */
  highlights: z.array(clipHighlight).max(500),
  /** Inbox when left out. */
  status: clipStatus.optional(),
  tags: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
  /** A note, in Markdown: the start of the item's notes. */
  note: z.string().max(CLIP_MAX_NOTE).optional(),
});
export type ClipRequest = z.infer<typeof clipRequest>;

/** POST /api/clipper/clips: where the clip went. */
export const clipResponse = z.object({
  binder: z.object({ id: z.string(), name: z.string() }),
  item: z.object({ id: z.string(), path: z.string(), title: z.string() }),
  /** False when the page or paper was in the binder already: the clip added to its item. */
  added: z.boolean(),
  /** How many highlights the clip added. */
  highlights: z.number().int().nonnegative(),
  /** The item's own file now: its PDF, its kept page, or none. */
  file: z.enum(["pdf", "page"]).nullable(),
  /** Bytes the clip stored. */
  bytes: z.number().int().nonnegative(),
  /** Why the PDF wasn't kept, when the clip asked for one. */
  pdfProblem: z.string().optional(),
});
export type ClipResponse = z.infer<typeof clipResponse>;

/** A binder the extension can save to. */
export const clipperBinder = z.object({
  id: z.string(),
  name: z.string(),
  /** Someone else's binder, shared with the caller to edit. */
  shared: z.boolean(),
});
export type ClipperBinder = z.infer<typeof clipperBinder>;

/** GET /api/clipper/binders: the binders the caller can add to, their own first, newest first. */
export const clipperBindersResponse = z.object({ binders: z.array(clipperBinder) });
export type ClipperBindersResponse = z.infer<typeof clipperBindersResponse>;

/** GET /api/clipper/match?url=…&doi=…: which binders hold this page or paper already. */
export const clipMatchQuery = z
  .object({ url: clipUrl.optional(), doi: z.string().min(1).max(220).optional() })
  .refine((query) => query.url || query.doi, "Send a url or a doi");
export type ClipMatchQuery = z.infer<typeof clipMatchQuery>;

export const clipMatch = z.object({
  binder: z.object({ id: z.string(), name: z.string() }),
  item: z.object({
    id: z.string(),
    path: z.string(),
    title: z.string(),
    /** Null for an item without a status. */
    status: z.string().nullable(),
    /** As YYYY-MM-DD, or empty. */
    added: z.string(),
  }),
  /** Its highlights, in the order they were made. */
  highlights: z.array(clipHighlight.extend({ id: z.string() })),
});
export type ClipMatch = z.infer<typeof clipMatch>;

export const clipMatchResponse = z.object({ matches: z.array(clipMatch) });
export type ClipMatchResponse = z.infer<typeof clipMatchResponse>;

/**
 * GET /api/lookup/search?q=…: papers whose title or authors match the words, from OpenAlex. It
 * runs on Scholarkit's key for Pro, or on the caller's own key: sent as an `OpenAlex-Key` header
 * (also without an account) or kept with the account. Without either: 403 plus_needed.
 */
export const paperSearchQuery = z.object({ q: z.string().trim().min(3).max(200) });
export type PaperSearchQuery = z.infer<typeof paperSearchQuery>;

/** A paper search found: the work as a lookup has it, and whether a free PDF of it is known. */
export const foundPaper = lookedUpWork.extend({
  /** OpenAlex's ID, e.g. W2741809807. */
  openAlexId: z.string(),
  freePdf: z.boolean(),
  /**
   * False when the search found only the title, authors and DOI (Plus): the apps look the work
   * up by its OpenAlex ID (`kind=openalex`) before adding it.
   */
  detailed: z.boolean(),
});
export type FoundPaper = z.infer<typeof foundPaper>;

export const paperSearchResponse = z.object({
  works: z.array(foundPaper),
  /** Found on Plus: Pro shows each paper's details too. */
  betterWithPro: z.boolean().optional(),
});
export type PaperSearchResponse = z.infer<typeof paperSearchResponse>;

/**
 * GET /api/lookup/search/access: how this caller may search, before any search. Titles and
 * authors (Plus) or every detail (Pro, an own key). Otherwise the same notices as a search:
 * 401 unauthorized, 403 plus_needed, 503 search_off.
 */
export const paperSearchAccessResponse = z.object({
  access: z.enum(["titles", "details"]),
});
export type PaperSearchAccessResponse = z.infer<typeof paperSearchAccessResponse>;

// Primary sources from open collections (Binder's Find a source, every plan): old books,
// newspapers, letters and pictures at the Internet Archive and Europeana, through our API
// (apps/api/src/source-search.ts).

export const sourceCollection = z.enum(["internet-archive", "europeana"]);
export type SourceCollection = z.infer<typeof sourceCollection>;

export const sourceType = z.enum(["book", "newspaper", "letter", "picture"]);
export type SourceType = z.infer<typeof sourceType>;

/** Languages a search can ask for, by their ISO 639-1 code. */
export const SOURCE_LANGUAGES = [
  "en",
  "nl",
  "fr",
  "de",
  "es",
  "it",
  "la",
  "pt",
  "da",
  "sv",
  "pl",
  "el",
] as const;
export type SourceLanguage = (typeof SOURCE_LANGUAGES)[number];

/** What a collection says about the rights in a scan, as one of a few names. */
export const sourceRights = z.enum([
  "public-domain",
  "cc0",
  "cc-by",
  "cc-by-sa",
  "cc-by-nd",
  "cc-nc",
  "in-copyright",
  "restricted",
  "unstated",
]);
export type SourceRights = z.infer<typeof sourceRights>;

/** The statements that let anyone keep a copy, also in a paid app: only these bring the scan. */
export const OPEN_SOURCE_RIGHTS: readonly SourceRights[] = [
  "public-domain",
  "cc0",
  "cc-by",
  "cc-by-sa",
  "cc-by-nd",
];

const sourceYear = z.coerce.number().int().min(1).max(2100);

/** GET /api/lookup/sources?q=…: filters are left out when empty. */
export const sourceSearchQuery = z.object({
  q: z.string().trim().min(3).max(200),
  from: sourceYear.optional(),
  to: sourceYear.optional(),
  language: z.enum(SOURCE_LANGUAGES).optional(),
  type: sourceType.optional(),
  collection: sourceCollection.optional(),
  /** Only sources whose scan can be added. */
  scan: z.enum(["1"]).optional(),
  /** From 1. */
  page: z.coerce.number().int().min(1).max(20).default(1),
});
export type SourceSearchQuery = z.infer<typeof sourceSearchQuery>;

/** Another copy or volume of the same edition. */
export const sourceCopy = z.object({
  id: z.string(),
  heldBy: z.string(),
  volume: z.string(),
  rights: sourceRights,
});
export type SourceCopy = z.infer<typeof sourceCopy>;

export const foundSource = z.object({
  /** `ia:<identifier>` or `europeana:/<dataset>/<record>`. */
  id: z.string(),
  collection: sourceCollection,
  type: sourceType,
  title: z.string(),
  /** Each as “Family, Given”, or as the collection writes it. */
  authors: z.array(z.string()),
  year: z.string(),
  /** When it was printed or written, as an EDTF date; empty when the collection doesn't say. */
  dated: z.string(),
  /** The publisher or printer. */
  publisher: z.string(),
  /** An ISO 639-1 code, or empty. */
  language: z.string(),
  heldBy: z.string(),
  volume: z.string(),
  rights: sourceRights,
  /** The source's page at its collection. */
  url: z.string(),
  /** A small picture of it, as a path on our server; null without one. */
  image: z.string().nullable(),
  /** The other copies and volumes of this edition the search found. */
  copies: z.array(sourceCopy),
});
export type FoundSource = z.infer<typeof foundSource>;

export const sourceSearchResponse = z.object({
  sources: z.array(foundSource),
  /** The collections this server searches. */
  collections: z.array(sourceCollection),
  /** The ones that didn't answer this time. */
  failed: z.array(sourceCollection),
  /** Another page may follow. */
  more: z.boolean(),
});
export type SourceSearchResponse = z.infer<typeof sourceSearchResponse>;

/** GET /api/lookup/source?id=…: everything Binder needs to add one source. */
export const sourceDetailsQuery = z.object({ id: z.string().min(4).max(300) });

export const sourceDetails = foundSource.omit({ copies: true }).extend({
  /** How many pages were scanned; null when not known. */
  pages: z.number().int().positive().nullable(),
  /** The scan, when it may and can be added. */
  scan: z
    .object({
      kind: z.enum(["pdf", "image"]),
      extension: z.string(),
      bytes: z.number().int().nonnegative().nullable(),
      /** Where our server gives it, for six hours. */
      path: z.string(),
    })
    .nullable(),
  /** Why there is no scan to add. */
  noScan: z.enum(["rights", "too-large", "no-file"]).nullable(),
  /** Where to read it: the holding library's own page when it has one, or else the collection's. */
  readAt: z.object({ name: z.string(), url: z.string() }),
});
export type SourceDetails = z.infer<typeof sourceDetails>;

export const sourceDetailsResponse = z.object({ source: sourceDetails });
export type SourceDetailsResponse = z.infer<typeof sourceDetailsResponse>;

// Related research (Binder, Plus and Pro): for one paper, the papers like it, the papers it
// cites and the papers that cite it, from OpenAlex through our API (apps/api/src/related.ts).

export const relatedKind = z.enum(["similar", "references", "cited-by"]);
export type RelatedKind = z.infer<typeof relatedKind>;

/** GET /api/lookup/related: the paper by its DOI, PubMed ID or OpenAlex ID. */
export const relatedQuery = z.object({
  kind: relatedKind,
  idKind: z.enum(["doi", "pubmed", "openalex"]),
  id: z.string().trim().min(1).max(300),
  /** From 1. References and Cited by come 25 at a time. */
  page: z.coerce.number().int().min(1).max(40).default(1),
  /** Cited by only: most cited first, or newest first. */
  sort: z.enum(["cited", "newest"]).default("cited"),
});
export type RelatedQuery = z.infer<typeof relatedQuery>;

export const relatedResponse = z.object({
  works: z.array(foundPaper),
  /** How many each tab holds, from the paper's OpenAlex record. */
  counts: z.object({
    similar: z.number().int().nonnegative(),
    references: z.number().int().nonnegative(),
    citedBy: z.number().int().nonnegative(),
  }),
  /** Another page follows. */
  more: z.boolean(),
});
export type RelatedResponse = z.infer<typeof relatedResponse>;

/** The most papers of a binder Suggestions looks at. */
export const SUGGESTIONS_SOURCES = 500;

/**
 * POST /api/lookup/suggestions (Pro): the binder's papers by DOI or PubMed ID. The binder can
 * live on the computer, so the app sends them; the server keeps nothing.
 */
export const suggestionsRequest = z.object({
  works: z
    .array(
      z.object({
        idKind: z.enum(["doi", "pubmed"]),
        id: z.string().trim().min(1).max(300),
      }),
    )
    .min(1)
    .max(SUGGESTIONS_SOURCES),
});
export type SuggestionsRequest = z.infer<typeof suggestionsRequest>;

/** A paper outside the binder, with how many of the binder's papers point to it, and how. */
export const suggestion = z.object({
  paper: foundPaper,
  /** How many of the binder's papers cite it. */
  citedBy: z.number().int().min(0),
  /** How many of the binder's papers it cites. */
  cites: z.number().int().min(0),
  /** How many of the binder's papers it is among the closest in meaning to. */
  similar: z.number().int().min(0),
});
export type Suggestion = z.infer<typeof suggestion>;

export const suggestionsResponse = z.object({
  /** The most pointed-to first, at most 50. */
  suggestions: z.array(suggestion),
  /** How many of the binder's papers OpenAlex knows. */
  known: z.number().int().min(0),
});
export type SuggestionsResponse = z.infer<typeof suggestionsResponse>;

// Citing from binders: Cursive, Polemic and Binder's notes search the works in the binders of
// the signed-in account (its own and those shared with it), read on the server from the binders'
// documents (apps/api/src/binders.ts). Every plan.

/** A binder the caller can cite from. GET /api/binders lists them. */
export const citableBinder = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.object({ id: z.string(), name: z.string() }),
  /** False for the caller's own binders. */
  shared: z.boolean(),
  /** How many sources it holds: every item but notes and thoughts. */
  works: z.number().int().nonnegative(),
});
export type CitableBinder = z.infer<typeof citableBinder>;

export const bindersResponse = z.object({ binders: z.array(citableBinder) });
export type BindersResponse = z.infer<typeof bindersResponse>;

/**
 * GET /api/binders/works?q=…&binders=id,id: the works whose title, authors, year, journal or IDs
 * hold every word, in the caller's binders or in the ones named. At most 20, best first.
 */
export const binderWorksQuery = z.object({
  q: z.string().trim().min(1).max(200),
  binders: z.string().max(4000).optional(),
});
export type BinderWorksQuery = z.infer<typeof binderWorksQuery>;

/** A work in a binder: the work as a lookup has it, and where it is. */
export const binderWork = lookedUpWork.extend({
  /** The binder's project id. */
  binder: z.string(),
  binderName: z.string(),
  /** The item's file id in the binder's document: it stays when the item is renamed. */
  item: z.string(),
  /** The item's path in the binder, as `items/Screen or paper.md`. */
  path: z.string(),
  /** Changes whenever the work's details change. */
  version: z.string(),
  /** How far the reader is with it in Binder (Binder's format.md "Statuses"). Older servers leave it out. */
  status: z.enum(["inbox", "to-read", "reading", "processed", "set-aside"]).optional(),
  /** The passages highlighted in it, in the order of the work: `514a`, and how each starts. */
  passages: z.array(z.object({ ref: z.string(), text: z.string() })).optional(),
});
export type BinderWork = z.infer<typeof binderWork>;

export const binderWorksResponse = z.object({ works: z.array(binderWork) });
export type BinderWorksResponse = z.infer<typeof binderWorksResponse>;

/** How far the reader is with an item in Binder (Binder's format.md, "Statuses"). */
export const binderStatus = z.enum([
  "inbox",
  "to-read",
  "reading",
  "processed",
  "set-aside",
]);
export type BinderStatus = z.infer<typeof binderStatus>;

/**
 * POST /api/binders/items/status: sets how far the reader is with items of binders they may
 * edit, as Waypoint does when a linked reading is done. Binders published one way from the
 * desktop app are left as they are.
 */
export const binderItemsStatusRequest = z.object({
  items: z
    .array(
      z.object({
        binder: z.string().min(1).max(64),
        item: z.string().min(1).max(200),
        status: binderStatus,
      }),
    )
    .min(1)
    .max(100),
});
export type BinderItemsStatusRequest = z.infer<typeof binderItemsStatusRequest>;

/** Each asked item: `changed`, `unchanged` (it had that status), `missing`, or `read-only` (the binder can't be changed here). */
export const binderItemsStatusResponse = z.object({
  items: z.array(
    z.object({
      binder: z.string(),
      item: z.string(),
      state: z.enum(["changed", "unchanged", "missing", "read-only"]),
    }),
  ),
});
export type BinderItemsStatusResponse = z.infer<typeof binderItemsStatusResponse>;

/** POST /api/binders/works/check: the cited works as their binders have them now. */
export const binderWorksCheckRequest = z.object({
  works: z
    .array(
      z.object({
        binder: z.string().min(1).max(64),
        item: z.string().min(1).max(200),
        /**
         * Where the item was, and its DOI: they find it when its file id changed, as when the
         * desktop app renamed it with its title.
         */
        path: z.string().max(1024).optional(),
        doi: z.string().max(300).optional(),
      }),
    )
    .max(500),
});
export type BinderWorksCheckRequest = z.infer<typeof binderWorksCheckRequest>;

/**
 * Each asked work the caller can still see: `found` with the work as it is now, `missing` when
 * its binder no longer has it. Works in binders the caller can't open are left out.
 */
export const binderWorksCheckResponse = z.object({
  works: z.array(
    z.object({
      binder: z.string(),
      item: z.string(),
      state: z.enum(["found", "missing"]),
      work: binderWork.optional(),
    }),
  ),
});
export type BinderWorksCheckResponse = z.infer<typeof binderWorksCheckResponse>;

// Sources from other binders (apps/api/src/binder-sources.ts): what a binder holds, for choosing
// from it and for lists that look in several binders; adding a source to another binder, where it
// stays in step with the one it came from; and reading one where it is. Every plan.

/** A source in a binder: its details, and how the reader has it there. */
export const binderSource = z.object({
  /** The item's path in the binder, as `items/Screen or paper.md`. */
  path: z.string(),
  title: z.string(),
  kind: z.string(),
  status: binderStatus.nullable(),
  authors: z.array(z.string()),
  year: z.string(),
  publishedIn: z.string(),
  doi: z.string(),
  isbn: z.string(),
  arxiv: z.string(),
  pmid: z.string(),
  url: z.string(),
  tags: z.array(z.string()),
  /** The topics it is on, as a whole or in one of its highlights. */
  topics: z.array(z.string()),
  /** The date it was added, as `YYYY-MM-DD`, or empty. */
  added: z.string(),
  /** Its original file, as a path from the item's folder; empty without one. */
  file: z.string(),
  /** The ID its copies in other binders share; empty when it is in this one only. */
  linked: z.string(),
});
export type BinderSource = z.infer<typeof binderSource>;

/**
 * GET /api/binders/:id/sources?version=…: every item but notes and thoughts. `sources` is null
 * when the binder is still the version asked with.
 */
export const binderSourcesResponse = z.object({
  version: z.string(),
  sources: z.array(binderSource).nullable(),
  /** Whether others see the binder too: sources added from it are copies of their own. */
  shared: z.boolean(),
});
export type BinderSourcesResponse = z.infer<typeof binderSourcesResponse>;

/** How many sources one request adds. */
export const ADD_SOURCES_MAX = 25;

/** POST /api/binders/:id/items/add: adds sources of another binder to this one. */
export const addSourcesRequest = z.object({
  from: z.string().min(1).max(64),
  /** Their paths in the binder they come from. */
  items: z.array(z.string().min(1).max(1024)).min(1).max(ADD_SOURCES_MAX),
  /**
   * Whether highlights come along to a binder that others see, or from one. Between two binders
   * that are the caller's alone they always do.
   */
  highlights: z.boolean().default(false),
});
export type AddSourcesRequest = z.infer<typeof addSourcesRequest>;

export const addSourcesResponse = z.object({
  items: z.array(
    z.object({
      from: z.string(),
      /** `there`: the binder has the source already. `missing`: the other one has it no more. */
      state: z.enum(["added", "there", "missing"]),
      /** Its path in this binder. */
      path: z.string().optional(),
    }),
  ),
  /** Whether the added sources stay in step with the ones they came from. */
  inStep: z.boolean(),
});
export type AddSourcesResponse = z.infer<typeof addSourcesResponse>;

/**
 * GET /api/binders/:id/links: the binder's sources that are in the caller's other binders too. By
 * the ID the copies share (`linked` in the item's file), the other binders each is in.
 */
export const binderLinksResponse = z.object({
  links: z.record(z.string(), z.array(z.object({ id: z.string(), name: z.string() }))),
  /** Whether others see this binder: a source added to it or from it is a copy of its own. */
  shared: z.boolean(),
});
export type BinderLinksResponse = z.infer<typeof binderLinksResponse>;

/** GET /api/binders/:id/items/copies?item=…: the other binders a source is in, with the notes there. */
export const sourceCopiesResponse = z.object({
  copies: z.array(
    z.object({
      binder: z.string(),
      name: z.string(),
      path: z.string(),
      status: binderStatus.nullable(),
      /** The notes on it there, in Markdown. */
      notes: z.string(),
    }),
  ),
});
export type SourceCopiesResponse = z.infer<typeof sourceCopiesResponse>;

/** GET /api/binders/:id/items/source?item=…: one source to read where it is. */
export const readSourceResponse = z.object({
  /** The item's Markdown file. */
  source: z.string(),
  highlights: z.string().optional(),
  transcript: z.string().optional(),
  /** Its original file: GET /api/projects/:id/assets/:hash has the bytes. */
  file: z
    .object({
      path: z.string(),
      hash: z.string(),
      size: z.number().int().nonnegative(),
      type: z.string(),
    })
    .nullable(),
});
export type ReadSourceResponse = z.infer<typeof readSourceResponse>;

// The citation check: Cursive and Polemic read a draft, and ask what the cited sources say where
// each citation stands. The server finds the cited item in the caller's binders, checks the quotes
// word for word, and picks the passages closest to a paraphrase; the app asks the model for a
// verdict on those. POST /api/binders/citations/check (apps/api/src/citation-check.ts).

/** How many citations one request checks. */
export const CITATION_CHECK_MAX = 25;

export const citationCheckRequest = z.object({
  citations: z
    .array(
      z.object({
        /** The app's own name for the citation: the answer carries it. */
        id: z.string().min(1).max(64),
        /** The cited item in a binder, as Cursive keeps it with the reference. */
        binder: z.string().min(1).max(64).optional(),
        item: z.string().min(1).max(200).optional(),
        path: z.string().max(1024).optional(),
        /**
         * The work's details: they find the item when its file id changed, and in every binder
         * when the citation names none (a BibTeX entry in Polemic).
         */
        work: z
          .object({
            doi: z.string().max(300).optional(),
            title: z.string().max(1000).optional(),
            year: z.string().max(20).optional(),
            /** The first author's family name. */
            author: z.string().max(200).optional(),
          })
          .optional(),
        /** The sentence the citation backs, as plain text. */
        sentence: z.string().max(4000),
        /** The quotes in it, without their quotation marks. */
        quotes: z.array(z.string().min(1).max(2000)).max(8).default([]),
        /** The cited page, or the first and last of a range. */
        page: z.number().int().min(1).max(100_000).optional(),
        pageTo: z.number().int().min(1).max(100_000).optional(),
        /** Also the passages closest to the sentence, for a paraphrase. */
        passages: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(CITATION_CHECK_MAX),
  /** Look for the passages by meaning too, on the caller's AI credits (Plus and Pro). */
  meaning: z.boolean().default(false),
});
export type CitationCheckRequest = z.infer<typeof citationCheckRequest>;

/**
 * Whether the source can be checked: `found` with text; else why not. `not_in_binder`: no binder
 * of the caller holds the work. `no_file`: the item has no PDF, EPUB, kept web page or recognized
 * picture. `no_text`: its file has no text (a scan not yet recognized).
 */
export const citationSourceState = z.enum([
  "found",
  "not_in_binder",
  "no_file",
  "no_text",
  "locked",
  "broken",
  "too_large",
  "unavailable",
]);
export type CitationSourceState = z.infer<typeof citationSourceState>;

/** A word of a quote or of the source, and whether the other side has it too. */
export const citationWord = z.object({ text: z.string(), same: z.boolean() });
export type CitationWord = z.infer<typeof citationWord>;

/** A passage of a source: its number in the source, its page (an EPUB's chapter) and its words. */
export const citationPassage = z.object({
  n: z.number().int(),
  page: z.number().int().nullable(),
  text: z.string(),
});
export type CitationPassage = z.infer<typeof citationPassage>;

export const citationCheckResponse = z.object({
  citations: z.array(
    z.object({
      id: z.string(),
      source: z.object({
        state: citationSourceState,
        /** The item, once a binder has it: also when its text can't be read. */
        binder: z.string().optional(),
        binderName: z.string().optional(),
        item: z.string().optional(),
        path: z.string().optional(),
        title: z.string().optional(),
        /** What its passages are on: a PDF's pages, an EPUB's chapters, or nothing (a web page). */
        unit: z.enum(["page", "chapter"]).nullable().optional(),
      }),
      /**
       * Each quote: `exact` when the source has it word for word, `close` when a passage has
       * most of its words (with the words that differ marked on both sides), `none` otherwise.
       */
      quotes: z.array(
        z.object({
          quote: z.string(),
          found: z.enum(["exact", "close", "none"]),
          passage: citationPassage.nullable(),
          /** With a cited page: whether the quote, or the place closest to it, is on it. */
          onPage: z.boolean().nullable(),
          quoteWords: z.array(citationWord).optional(),
          sourceWords: z.array(citationWord).optional(),
        }),
      ),
      /**
       * The passages closest to the sentence, the best first, when asked for: by its words, by
       * its meaning and from the cited page. `team_policy`: the binder's team has turned AI
       * off, so there are none.
       */
      passages: z.array(citationPassage).optional(),
      refused: z.enum(["team_policy"]).optional(),
      /**
       * What the binder's team allows for AI, where that is less than everything: the person's
       * own key or a model on their computer (`own`), or their computer only (`local`). The app
       * asks a model about the passages only when it is one of these.
       */
      ai: z.enum(["own", "local"]).optional(),
      /** A passage closer in meaning in another source of the same binder. */
      elsewhere: z
        .object({
          binder: z.string(),
          item: z.string(),
          path: z.string(),
          title: z.string(),
          page: z.number().int().nullable(),
          text: z.string(),
        })
        .optional(),
    }),
  ),
  /**
   * Whether passages were looked for by meaning: `used`, or why not. `not_asked`, `plus_needed`
   * (Free), `used_up` (this month's AI credits), `unavailable` (not set up, or not answering).
   */
  meaning: z.enum(["used", "not_asked", "plus_needed", "used_up", "unavailable"]),
});
export type CitationCheckResponse = z.infer<typeof citationCheckResponse>;

/** GET /api/account/openalex-key: whether the account keeps an own key, and how it ends. */
export const openAlexKeyResponse = z.object({
  saved: z.boolean(),
  /** The key's last four characters. */
  ending: z.string().nullable(),
});
export type OpenAlexKeyResponse = z.infer<typeof openAlexKeyResponse>;

/** PUT /api/account/openalex-key: checked with OpenAlex once, then kept encrypted. */
export const openAlexKeyRequest = z.object({ key: z.string().trim().min(8).max(200) });
export type OpenAlexKeyRequest = z.infer<typeof openAlexKeyRequest>;

// The assistant (one in every app): the apps run the agent loop and their own tools, and ask the
// model one turn at a time through POST /api/assistant/turn, which runs on Scholarkit's model
// (Mistral) for Plus and Pro. An own key or a model on the user's computer never goes through it.
// The messages and tools are in the OpenAI chat format, which Mistral speaks too.

/** A tool call the model asks for; `arguments` is a JSON object as text. */
export const assistantToolCall = z.object({
  id: z.string().min(1).max(200),
  type: z.literal("function"),
  function: z.object({
    name: z.string().min(1).max(64),
    arguments: z.string().max(100_000),
  }),
});
export type AssistantToolCall = z.infer<typeof assistantToolCall>;

export const assistantMessage = z.discriminatedUnion("role", [
  z.object({ role: z.literal("system"), content: z.string() }),
  z.object({ role: z.literal("user"), content: z.string() }),
  z.object({
    role: z.literal("assistant"),
    content: z.string(),
    tool_calls: z.array(assistantToolCall).max(32).optional(),
  }),
  z.object({
    role: z.literal("tool"),
    tool_call_id: z.string().min(1).max(200),
    content: z.string(),
  }),
]);
export type AssistantMessage = z.infer<typeof assistantMessage>;
/** The model's answer to one turn: text, tool calls or both. */
export type AssistantReply = Extract<AssistantMessage, { role: "assistant" }>;

/** A tool the model may call; `parameters` is a JSON Schema object. */
export const assistantToolSpec = z.object({
  type: z.literal("function"),
  function: z.object({
    name: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
    description: z.string().max(2000),
    parameters: z.record(z.string(), z.unknown()),
  }),
});
export type AssistantToolSpec = z.infer<typeof assistantToolSpec>;

/** The apps that ask the assistant themselves. Figure and Chart have no projects of their own. */
export const askingApp = z.enum([...scholarkitApp.options, "figure", "chart"]);
/** Which app the model's tokens are counted for: one that asks, or Primer's Practice. */
export const assistantApp = z.enum([...askingApp.options, "primer"]);
export type AssistantApp = z.infer<typeof assistantApp>;

/**
 * POST /api/assistant/turn: one model turn. Answers a stream of server-sent events, each a JSON
 * `assistantTurnEvent`: text as it comes, then `done` with the whole reply (or `error`). Before
 * the stream starts it answers notices instead: 401 unauthorized, 403 plus_needed (Free),
 * 429 assistant_used_up (this month's share is used) or rate_limited, 413 too_long,
 * 503 assistant_off (no model on this server), 502 model_unavailable.
 */
export const assistantTurnRequest = z.object({
  app: askingApp,
  /** The conversation, the system message first. */
  messages: z.array(assistantMessage).min(1).max(400),
  tools: z.array(assistantToolSpec).max(48).default([]),
  /**
   * "small": a short, simple job (Cursive's Fill column), which the server may give a smaller
   * model. Left out: the assistant's model.
   */
  size: z.enum(["small"]).optional(),
  /**
   * The project the conversation is about. A team it is shared with can keep our models away
   * from it: 403 "team_ai_policy". Left out by older apps and outside a project.
   */
  project: z.string().max(64).optional(),
});
export type AssistantTurnRequest = z.input<typeof assistantTurnRequest>;

export const assistantTurnEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), delta: z.string() }),
  z.object({
    type: z.literal("done"),
    message: assistantMessage,
    /** This month's share used after this turn, rounded to the nearest whole percent, at most 100. */
    usedPercent: z.number().int().min(0).max(100),
  }),
  /** The model failed after the stream started; what was sent so far stands. */
  z.object({ type: z.literal("error"), error: z.string(), message: z.string() }),
]);
export type AssistantTurnEvent = z.infer<typeof assistantTurnEvent>;

/**
 * GET /api/assistant/access: whether the caller may use Scholarkit's model, before any question,
 * so the apps show the upgrade notice or the share used at once. Same notices as a turn
 * (401, 403 plus_needed, 503 assistant_off); a used-up month answers 200 with usedPercent 100.
 */
export const assistantAccessResponse = z.object({
  /** Who runs the model, for "Your question goes to Mistral". */
  provider: z.string(),
  usedPercent: z.number().int().min(0).max(100),
  /** Start of the next UTC month, when the share starts again. */
  resetsAt: z.iso.datetime(),
  /** Left out by servers from before credits. */
  credits: aiCredits.optional(),
});
export type AssistantAccessResponse = z.infer<typeof assistantAccessResponse>;

// Assistant memory (apps/api/src/assistant-memory.ts): short notes the assistant keeps for one
// person, at three levels: about them, about an app, about a project. Plus and Pro, with any model.
// Off until the person turns it on for the account; each app and project can follow that or have
// its own setting. No screen lists the notes: the apps get them only to send to the model.

/** What a note is about: the person (every app), the app, or the project. */
export const memoryLevel = z.enum(["you", "app", "project"]);
export type MemoryLevel = z.infer<typeof memoryLevel>;

/** A desktop folder outside the account: the id the app keeps in the folder. */
export const memoryFolderId = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

/**
 * Where the assistant works: the app, and the project open in it (a project in the account, or a
 * desktop folder by its id), if any. As query parameters of the GET routes.
 */
export const memoryPlace = z.object({
  app: scholarkitApp,
  project: z.string().min(1).max(64).optional(),
  folder: memoryFolderId.optional(),
});
export type MemoryPlace = z.infer<typeof memoryPlace>;

/** A setting: on, off, or follow the level above (the app follows the account, the project the app). */
export const memorySettingValue = z.enum(["on", "off", "follow"]);
export type MemorySettingValue = z.infer<typeof memorySettingValue>;

/**
 * GET /api/assistant/memory/settings (?app=…&project=… or &folder=…): the switches that decide
 * whether the assistant remembers here. Without an app, the account's only.
 */
export const memorySettingsResponse = z.object({
  /** The plan has memory (Plus and Pro). */
  planAllows: z.boolean(),
  /** The account's switch; off until the person turns it on. */
  account: z.boolean(),
  /** The app's own setting, when an app was asked about. */
  app: memorySettingValue.nullable(),
  /** The project's own setting, when a project or folder was asked about. */
  project: memorySettingValue.nullable(),
  /** Whether the assistant remembers here, all of the above taken together. */
  on: z.boolean(),
});
export type MemorySettingsResponse = z.infer<typeof memorySettingsResponse>;

/**
 * PUT /api/assistant/memory/settings: changes one switch. The account's takes on or off; an app's
 * or a project's also follow. Answers the settings for the place sent, as the GET does.
 */
export const memorySettingRequest = z.object({
  place: memoryPlace.partial({ app: true }).default({}),
  /** Which switch. */
  set: z.enum(["account", "app", "project"]),
  value: memorySettingValue,
});
export type MemorySettingRequest = z.input<typeof memorySettingRequest>;

/** A note as the model gets it: its id, so the assistant can replace it, and the words. */
export const memoryNote = z.object({ id: z.string(), note: z.string() });
export type MemoryNote = z.infer<typeof memoryNote>;

/**
 * GET /api/assistant/memory/context?app=…(&project=… or &folder=…): the notes to add to the
 * system message, once per conversation. Empty, with on false, when memory is off here or the
 * plan has none.
 */
export const memoryContextResponse = z.object({
  on: z.boolean(),
  you: z.array(memoryNote),
  app: z.array(memoryNote),
  project: z.array(memoryNote),
});
export type MemoryContextResponse = z.infer<typeof memoryContextResponse>;

/** The longest note, in characters. */
export const MEMORY_NOTE_MAX = 200;

/**
 * POST /api/assistant/memory: the assistant's `remember` tool saves a note. 403 memory_off when
 * memory is off here, plus_needed on Free; 400 not_kept for a note that looks like a key or an
 * email address. A full list (40 notes) drops its oldest note.
 */
export const memoryRememberRequest = z.object({
  place: memoryPlace,
  level: memoryLevel,
  note: z.string().trim().min(1).max(MEMORY_NOTE_MAX),
  /** A note this one replaces, by its id from the context. */
  replaces: z.string().max(64).optional(),
});
export type MemoryRememberRequest = z.input<typeof memoryRememberRequest>;

/**
 * DELETE /api/assistant/memory?clear=…: clears what the assistant remembers, for good. "project"
 * (with project or folder) and "app" (with app) clear one level there; "all" clears everything,
 * in every app. Answers how many notes went.
 */
export const memoryClearQuery = z.object({
  clear: z.enum(["project", "app", "all"]),
  app: scholarkitApp.optional(),
  project: z.string().min(1).max(64).optional(),
  folder: memoryFolderId.optional(),
});
export type MemoryClearQuery = z.infer<typeof memoryClearQuery>;

export const memoryClearResponse = z.object({ cleared: z.number().int().min(0) });
export type MemoryClearResponse = z.infer<typeof memoryClearResponse>;

// AI apps connected over MCP (apps/api/src/oauth.ts and mcp.ts): a user lets their own AI app,
// such as Claude or ChatGPT, read and add to their binders and Cursive projects, and read their
// study plans. The app signs in with OAuth 2.1
// (authorization code with PKCE) and calls the MCP server at /mcp with its token.

/** What an AI app may do: read binders and Cursive projects, and add to them when the user allows it; read study plans. */
export const aiAppScope = z.enum([
  "binders:read",
  "binders:write",
  "cursive:read",
  "cursive:write",
  "polemic:read",
  "polemic:write",
  "primer:read",
  "primer:write",
  "waypoint:read",
  "waypoint:write",
]);
export type AiAppScope = z.infer<typeof aiAppScope>;

/**
 * The authorization request the AI app sent the browser with (/oauth/authorize?…), passed on
 * by the consent page as it came. The API checks it again on every step.
 */
export const oauthAuthorizeParams = z.object({
  response_type: z.string().max(20),
  client_id: z.string().min(1).max(2048),
  redirect_uri: z.string().min(1).max(2048),
  code_challenge: z.string().min(43).max(128),
  code_challenge_method: z.string().max(10).optional(),
  state: z.string().max(1024).optional(),
  scope: z.string().max(1024).optional(),
  resource: z.string().max(2048).optional(),
});
export type OauthAuthorizeParams = z.infer<typeof oauthAuthorizeParams>;

/** A binder the consent page lists, to pick which ones the AI app sees. */
export const aiAppBinder = z.object({
  id: z.string(),
  name: z.string(),
  /** Someone else's binder shared with the user; its owner's name. */
  ownerName: z.string().nullable(),
  /** The user can only read it, so the AI app can't add to it either. */
  readOnly: z.boolean(),
});
export type AiAppBinder = z.infer<typeof aiAppBinder>;

/** What an AI app may do in an app that has projects: add to them, and in which ones. */
export const aiAppProjectsAccess = z.object({
  write: z.boolean(),
  /** Every one the user can open, also new ones; otherwise only `ids`. */
  all: z.boolean(),
  ids: z.array(z.string().max(100)).max(500),
});
export type AiAppProjectsAccess = z.infer<typeof aiAppProjectsAccess>;

/** What an AI app may do in an app it uses as a whole: read it, or also add to it and change it. */
export const aiAppWholeAccess = z.object({ write: z.boolean() });
export type AiAppWholeAccess = z.infer<typeof aiAppWholeAccess>;

/** What the user lets an AI app do, per app: null where it may not use the app. */
export const aiAppAccess = z.object({
  binder: aiAppProjectsAccess.nullable(),
  cursive: aiAppProjectsAccess.nullable(),
  polemic: aiAppProjectsAccess.nullable().default(null),
  primer: aiAppWholeAccess.nullable().default(null),
  waypoint: aiAppWholeAccess.nullable(),
});
export type AiAppAccess = z.infer<typeof aiAppAccess>;

/** What an AI app asked for, per app: null where it didn't ask for the app. */
const aiAppAsksIn = z.object({
  write: z.boolean(),
  /** It asked to add, but the account is an admin, which never lets an AI app add. */
  admin: z.boolean().optional(),
});
export const aiAppAsks = z.object({
  binder: aiAppAsksIn.nullable(),
  cursive: aiAppAsksIn.nullable(),
  polemic: aiAppAsksIn.nullable(),
  primer: aiAppAsksIn.nullable(),
  waypoint: aiAppAsksIn.nullable(),
});
export type AiAppAsks = z.infer<typeof aiAppAsks>;

/** POST /api/oauth/authorize/check: what the consent page shows for a request. */
export const oauthConsentInfo = z.object({
  client: z.object({
    name: z.string(),
    uri: z.string().nullable(),
    /** Where the browser goes back to: the host or an app's scheme; null for an app on this computer (loopback). */
    returnsTo: z.string().nullable(),
  }),
  /** Whether the app asked to add to binders, not only read them. */
  asksWrite: z.boolean(),
  /** Connecting an AI app needs Plus or Pro. */
  planAllows: z.boolean(),
  binders: z.array(aiAppBinder),
  /** What the user allowed this app before, to start the form from. */
  current: z
    .object({
      write: z.boolean(),
      allBinders: z.boolean(),
      binderIds: z.array(z.string()),
    })
    .nullable(),
  /** What the app asks for in each app. */
  asks: aiAppAsks,
  /** The Cursive projects the user can open, to pick which ones the AI app sees. */
  cursiveProjects: z.array(aiAppBinder),
  /** The Polemic projects the user can open, likewise. */
  polemicProjects: z.array(aiAppBinder),
  /** What the user allowed this app before, per app. */
  currentAccess: aiAppAccess.nullable(),
});
export type OauthConsentInfo = z.infer<typeof oauthConsentInfo>;

/** POST /api/oauth/authorize: the user's answer on the consent page. */
export const oauthConsentRequest = z.object({
  request: oauthAuthorizeParams,
  allow: z.boolean(),
  write: z.boolean().default(false),
  allBinders: z.boolean().default(true),
  binderIds: z.array(z.string().max(100)).max(500).default([]),
  /** The answer per app; when given, write, allBinders and binderIds are left aside. */
  access: aiAppAccess.optional(),
});
export type OauthConsentRequest = z.input<typeof oauthConsentRequest>;

/** POST /api/oauth/authorize: where to send the browser, with the code or the refusal. */
export const oauthConsentResponse = z.object({ redirectTo: z.string() });
export type OauthConsentResponse = z.infer<typeof oauthConsentResponse>;

/** A connected AI app on the account page. */
export const aiAppInfo = z.object({
  id: z.string(),
  name: z.string(),
  uri: z.string().nullable(),
  write: z.boolean(),
  allBinders: z.boolean(),
  /** How many binders it may see when not all of them. */
  binders: z.number().int().nonnegative(),
  /** The binders it may see when not all of them. */
  binderIds: z.array(z.string()),
  /** The app asked to add to binders, so the user may let it. */
  askedWrite: z.boolean(),
  /** What it may do now, per app. */
  access: aiAppAccess,
  /** What it asked for, per app: what Edit access may allow. */
  asks: aiAppAsks,
  /** Requests it made this UTC month. */
  callsThisMonth: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});
export type AiAppInfo = z.infer<typeof aiAppInfo>;

/** GET /api/ai-apps: the account's connected AI apps and the address to connect another. */
export const aiAppsResponse = z.object({
  apps: z.array(aiAppInfo),
  /** The MCP server's address, to paste into an AI app. */
  address: z.string(),
  /** Connecting an AI app needs Plus or Pro. */
  planAllows: z.boolean(),
  /** The binders the user can open, to choose from in Edit access. */
  binders: z.array(aiAppBinder),
  /** The Cursive projects the user can open, to choose from in Edit access. */
  cursiveProjects: z.array(aiAppBinder),
  /** The Polemic projects the user can open, likewise. */
  polemicProjects: z.array(aiAppBinder),
  /** Requests today from all the account's AI apps, and how many the plan allows a UTC day. */
  today: z.object({
    calls: z.number().int().nonnegative(),
    perDay: z.number().int().nonnegative(),
  }),
});
export type AiAppsResponse = z.infer<typeof aiAppsResponse>;

/** PATCH /api/ai-apps/:id: what a connected AI app may do from now on. */
export const aiAppAccessRequest = z.object({
  write: z.boolean().default(false),
  allBinders: z.boolean().default(true),
  binderIds: z.array(z.string().max(100)).max(500).default([]),
  /** The access per app; when given, write, allBinders and binderIds are left aside. */
  access: aiAppAccess.optional(),
});
export type AiAppAccessRequest = z.input<typeof aiAppAccessRequest>;

// Syllabus import (Waypoint): POST /api/waypoint/import reads a course guide (a PDF, or a link to
// the course page) with Scholarkit's model and answers with what it found, for the app to show
// before anything is added (apps/api/src/waypoint-import.ts). Plus and Pro, counted in the
// assistant's monthly share. A link to a calendar (.ics) comes back as it is, for the app to read
// itself: that needs no model, and every signed-in plan may.

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalDay = z.union([day, z.literal("")]);
const optionalTime = z.union([
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  z.literal(""),
]);

/** What the app knows of the year it imports into, so "week 3" becomes a day. */
export const waypointImportContext = z.object({
  today: day,
  /** The year or period the course runs in. */
  starts: day,
  ends: day,
  /** Its periods, as the year names them. */
  periods: z
    .array(z.object({ name: z.string().max(80), starts: day, ends: day }))
    .max(12)
    .default([]),
  /** The interface language, such as "nl": the names the model writes stay as the guide has them. */
  language: z.string().max(16).default("en"),
});
export type WaypointImportContext = z.input<typeof waypointImportContext>;

export const waypointImportRequest = z.object({
  source: z.discriminatedUnion("kind", [
    /** A PDF, base64. */
    z.object({
      kind: z.literal("pdf"),
      name: z.string().max(300),
      data: z.string().min(1),
    }),
    z.object({ kind: z.literal("link"), url: z.string().min(1).max(4096) }),
  ]),
  context: waypointImportContext,
});
export type WaypointImportRequest = z.input<typeof waypointImportRequest>;

/** One thing the model found; `when` is how the guide says it, for one whose day is a guess. */
const found = {
  title: z.string().min(1).max(300),
  /** Its day; empty when the guide gives none Waypoint could work out. */
  on: optionalDay,
  time: optionalTime,
  /** True when the day is a guess, as for "week 12, date to confirm". */
  unsure: z.boolean(),
  when: z.string().max(120),
};

export const syllabusDeadline = z.object({
  ...found,
  kind: z.enum(["exam", "hand-in", "presentation"]),
  /** As the guide says it: "30%", "pass or fail". */
  weight: z.string().max(60),
});
export const syllabusReading = z.object({
  ...found,
  /** How many pages, when the guide says; 0 when it doesn't. */
  pages: z.number().int().min(0).max(5000),
  /** Its DOI or ISBN, when the guide gives one; empty when it doesn't. Older servers leave them out. */
  doi: z.string().max(220).default(""),
  isbn: z.string().max(20).default(""),
});
export const syllabusLecture = z.object({
  ...found,
  where: z.string().max(120),
});
export const syllabusTopic = z.object({
  title: z.string().min(1).max(300),
  /** The lecture or week it was taught in, as written. */
  lecture: z.string().max(40),
});

export const syllabus = z.object({
  course: z.object({
    title: z.string().max(200),
    code: z.string().max(40),
    /** What the course is worth, such as 6 ECTS; null when the guide doesn't say, or on older servers. */
    credits: z.number().positive().max(300).nullable().default(null),
  }),
  deadlines: z.array(syllabusDeadline).max(200),
  readings: z.array(syllabusReading).max(300),
  lectures: z.array(syllabusLecture).max(300),
  topics: z.array(syllabusTopic).max(200),
});
export type Syllabus = z.infer<typeof syllabus>;
export type SyllabusDeadline = z.infer<typeof syllabusDeadline>;
export type SyllabusReading = z.infer<typeof syllabusReading>;
export type SyllabusLecture = z.infer<typeof syllabusLecture>;
export type SyllabusTopic = z.infer<typeof syllabusTopic>;

/**
 * POST /api/waypoint/readings: adds a course's readings to a binder the caller may edit, or to a
 * new binder of theirs with the name given. A reading with a DOI or ISBN is looked up first.
 */
export const waypointReadingsRequest = z.object({
  binder: z.union([
    z.object({ id: z.string().min(1).max(64) }),
    z.object({ name: projectName }),
  ]),
  /** Where the new items start in Binder. */
  status: binderStatus.default("to-read"),
  readings: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(300),
        doi: z.string().max(220).default(""),
        isbn: z.string().max(20).default(""),
      }),
    )
    .min(1)
    .max(100),
});
export type WaypointReadingsRequest = z.input<typeof waypointReadingsRequest>;

/**
 * The binder, and each reading's item in the order asked: `looked-up` by its DOI or ISBN,
 * `by-title` when it had none or the lookup found nothing, `already` when the binder had it.
 */
export const waypointReadingsResponse = z.object({
  binder: z.object({ id: z.string(), name: z.string() }),
  readings: z.array(
    z.object({
      item: z.string(),
      path: z.string(),
      title: z.string(),
      found: z.enum(["looked-up", "by-title", "already"]),
    }),
  ),
});
export type WaypointReadingsResponse = z.infer<typeof waypointReadingsResponse>;

/** The apps a deadline's work can be written in. */
export const writingApp = z.enum(["cursive", "polemic"]);
export type WritingApp = z.infer<typeof writingApp>;

/**
 * POST /api/waypoint/documents: Start writing on a deadline. Makes a project of the app in the
 * caller's account with the deadline's brief: Cursive a page with the brief as its properties,
 * Polemic an article with the brief as comments and, with a binder, its works as `references.bib`.
 */
export const waypointDocumentRequest = z.object({
  app: writingApp,
  title: z.string().trim().min(1).max(200),
  brief: z
    .object({
      course: z.string().max(200).default(""),
      /** As people read it: "Friday 26 March, 17:00". */
      due: z.string().max(100).default(""),
      length: z.string().max(200).default(""),
      weight: z.string().max(100).default(""),
      handIn: z.string().max(300).default(""),
      notes: z.string().max(4000).default(""),
    })
    .default({ course: "", due: "", length: "", weight: "", handIn: "", notes: "" }),
  /** The course's binder: Polemic gets its works as the bibliography. */
  binder: z.string().min(1).max(64).optional(),
  /** A thesis's chapters: each gets a page in Cursive, or a file `main.tex` puts in in Polemic. */
  chapters: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        length: z.string().max(200).default(""),
      }),
    )
    .max(60)
    .default([]),
  /**
   * The project the thesis's other chapters are in: these are added to it. A new project is made
   * when it's gone, is another app's or can't be written to here.
   */
  project: z.string().min(1).max(64).optional(),
});
export type WaypointDocumentRequest = z.input<typeof waypointDocumentRequest>;

export const waypointDocumentResponse = z.object({
  project: z.object({ id: z.string(), name: z.string(), app: writingApp }),
  /** How many works of the binder went into the bibliography. */
  references: z.number().int().nonnegative(),
  /** Each chapter's file, in the order they were sent. */
  chapters: z.array(z.object({ id: z.string(), path: z.string() })).optional(),
});
export type WaypointDocumentResponse = z.infer<typeof waypointDocumentResponse>;

/** POST /api/projects/progress: how far linked documents are, as Waypoint shows them on deadlines. */
export const projectsProgressRequest = z.object({
  projects: z.array(z.string().min(1).max(64)).min(1).max(50),
  /** Also the words of each file, for a thesis's chapters. */
  files: z.boolean().default(false),
});
export type ProjectsProgressRequest = z.infer<typeof projectsProgressRequest>;

/**
 * Each asked project: `found` with its words (as its app counts them) and when it was last
 * edited, or `missing` when it's gone or the caller can no longer open it.
 */
export const projectsProgressResponse = z.object({
  projects: z.array(
    z.discriminatedUnion("state", [
      z.object({
        id: z.string(),
        state: z.literal("found"),
        app: projectApp,
        name: z.string(),
        words: z.number().int().nonnegative(),
        /** ISO time. */
        edited: z.string(),
        /** The files that have words, when they were asked for: pages, or `.tex` files. */
        files: z
          .array(
            z.object({
              id: z.string(),
              path: z.string(),
              words: z.number().int().nonnegative(),
            }),
          )
          .optional(),
      }),
      z.object({ id: z.string(), state: z.literal("missing") }),
    ]),
  ),
});
export type ProjectsProgressResponse = z.infer<typeof projectsProgressResponse>;
export type ProjectProgress = ProjectsProgressResponse["projects"][number];

/**
 * POST /api/waypoint/notes: Take notes on a lecture. Adds a page for the lecture to the course's
 * notes, a Cursive project of the caller's; makes that project when the course has none, or when
 * the one it names is gone or can't be written to here.
 */
export const waypointNotesRequest = z.object({
  /** The course's notes project, if it has one. */
  project: z.string().min(1).max(64).optional(),
  course: z.string().trim().min(1).max(200),
  lecture: z.object({
    title: z.string().trim().min(1).max(200),
    /** YYYY-MM-DD */
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    /** The topics taught in it, as headings to start from. */
    topics: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  }),
});
export type WaypointNotesRequest = z.input<typeof waypointNotesRequest>;

/** The page added and the project it is in: `created` when the project is new. */
export const waypointNotesResponse = z.object({
  project: z.object({ id: z.string(), name: z.string() }),
  created: z.boolean(),
  page: z.object({ id: z.string(), path: z.string() }),
});
export type WaypointNotesResponse = z.infer<typeof waypointNotesResponse>;

/** POST /api/waypoint/notes/read: notes pages as they are now, for the lectures and topics that link them. */
export const waypointNotesReadRequest = z.object({
  project: z.string().min(1).max(64),
  /** Each page's file id, and where it was: it finds a page whose id changed. */
  pages: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        path: z.string().max(1024).default(""),
      }),
    )
    .min(1)
    .max(50),
});
export type WaypointNotesReadRequest = z.input<typeof waypointNotesReadRequest>;

/**
 * Each asked page: `found` with its path and title now, its words and the start of its text,
 * or `missing`. A project the caller can't open answers every page `missing`.
 */
export const waypointNotesReadResponse = z.object({
  pages: z.array(
    z.discriminatedUnion("state", [
      z.object({
        id: z.string(),
        state: z.literal("found"),
        path: z.string(),
        title: z.string(),
        words: z.number().int().nonnegative(),
        /** The page's text without its Markdown, at most 600 characters. */
        excerpt: z.string(),
        /** Its `##` sections, as a lecture's topics start them: each heading and its text. */
        sections: z.array(z.object({ heading: z.string(), excerpt: z.string() })),
      }),
      z.object({ id: z.string(), state: z.literal("missing") }),
    ]),
  ),
});
export type WaypointNotesReadResponse = z.infer<typeof waypointNotesReadResponse>;
export type NotesPage = WaypointNotesReadResponse["pages"][number];

// Practice (Primer, Quiz me in Waypoint before): questions written from the student's own material, the part of a lecture's
// notes page in Cursive on the topic and the passages of their Binder readings about it, each
// question with the passage it rests on (apps/api/src/waypoint-quiz.ts). Plus and Pro, in the
// assistant's monthly share.

/** A source to quiz from: a notes page of a Cursive project, or an item of a binder. */
export const waypointQuizSource = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("notes"),
    project: z.string().min(1).max(64),
    /** The page's file id, and where it was: it finds a page whose id changed. */
    page: z.string().min(1).max(200),
    path: z.string().max(1024).default(""),
  }),
  z.object({
    kind: z.literal("reading"),
    binder: z.string().min(1).max(64),
    /** The item's file id, and where it was. */
    item: z.string().min(1).max(200),
    path: z.string().max(1024).default(""),
  }),
]);
export type WaypointQuizSource = z.input<typeof waypointQuizSource>;

/** The topic a quiz is on, as the course file has it. */
export const waypointQuizTopic = z.object({
  course: z.string().trim().max(200).default(""),
  title: z.string().trim().min(1).max(200),
  lecture: z.string().trim().max(100).default(""),
  covers: z.string().trim().max(2000).default(""),
  /** The topic's own notes in Waypoint. */
  notes: z.string().trim().max(8000).default(""),
  /** Where it went wrong before, the newest last. */
  missed: z.array(z.string().trim().max(500)).max(4).default([]),
});
export type WaypointQuizTopic = z.input<typeof waypointQuizTopic>;

/** POST /api/waypoint/quiz/sources: what each source has on the topic, before the quiz. */
export const waypointQuizSourcesRequest = z.object({
  topic: waypointQuizTopic,
  sources: z.array(waypointQuizSource).max(12),
});
export type WaypointQuizSourcesRequest = z.input<typeof waypointQuizSourcesRequest>;

/** Why a source has no text to quiz from. */
export const quizNoText = z.enum([
  "no file",
  "no text",
  "locked",
  "broken",
  "too large",
  "unavailable",
]);
export type QuizNoText = z.infer<typeof quizNoText>;

/**
 * Each asked source, in order: `ready` with what a quiz would read of it, `no_text` when its file
 * has no text (a scanned PDF before Recognize the text), `nothing_on_topic` when it says nothing
 * on the topic, or `missing` when it is gone or the caller can't open it.
 */
export const waypointQuizSourceState = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("ready"),
    title: z.string(),
    /** Words a quiz would read of it. */
    words: z.number().int().nonnegative(),
    /** Notes: the part under the topic's heading, or the whole page. A reading: its passages. */
    part: z.enum(["section", "page", "passages"]),
    /** A reading's passages: how many, and the first and last page they are on. */
    passages: z.number().int().nonnegative(),
    pages: z.object({ first: z.number().int(), last: z.number().int() }).nullable(),
  }),
  z.object({ state: z.literal("no_text"), title: z.string(), reason: quizNoText }),
  z.object({ state: z.literal("nothing_on_topic"), title: z.string() }),
  z.object({ state: z.literal("missing") }),
]);
export type WaypointQuizSourceState = z.infer<typeof waypointQuizSourceState>;

export const waypointQuizSourcesResponse = z.object({
  sources: z.array(waypointQuizSourceState),
});
export type WaypointQuizSourcesResponse = z.infer<typeof waypointQuizSourcesResponse>;

/** POST /api/waypoint/quiz: a quiz on a topic, from the sources picked, or from the topic alone. */
export const waypointQuizRequest = z.object({
  topic: waypointQuizTopic,
  /** The language to write the questions in, as a code: `nl`. */
  language: z.string().trim().min(2).max(35).default("en"),
  sources: z.array(waypointQuizSource).max(8).default([]),
});
export type WaypointQuizRequest = z.input<typeof waypointQuizRequest>;

export const waypointQuizQuestion = z.object({
  question: z.string(),
  /** Two to four choices; the right one at `answer`. */
  choices: z.array(z.string()).min(2).max(4),
  answer: z.number().int().nonnegative(),
  /** What the question tests, in a few words. */
  point: z.string(),
  /** Why the right choice is right. */
  why: z.string(),
  /** The passage it rests on: the source's place in the request, its page and the words. */
  from: z
    .object({
      source: z.number().int().nonnegative(),
      page: z.number().int().nullable(),
      quote: z.string(),
    })
    .nullable(),
});
export type WaypointQuizQuestion = z.infer<typeof waypointQuizQuestion>;

/**
 * The questions, and whether they come from the sources: false when none could be read or the
 * model's questions couldn't be found in them, and the quiz was written from the topic alone.
 */
export const waypointQuizResponse = z.object({
  questions: z.array(waypointQuizQuestion).min(1),
  fromMaterial: z.boolean(),
  /** This month's share of the assistant used after the quiz, 0 to 100. */
  usedPercent: z.number().int().min(0).max(100),
});
export type WaypointQuizResponse = z.infer<typeof waypointQuizResponse>;

// Practice's quiz master (Primer, Plus and Pro): our model writes the whole quiz up front, one tool
// call a question, with the answers, a hint and the points a good answer makes. The server seals
// that plan into a token, so the app gets only the questions; answers are checked by the server,
// by code where it can and by a marking call for short answers and sketches
// (apps/api/src/waypoint-quiz-master.ts).

/** How a quiz runs: practice gets harder as it goes and helps; an exam rehearsal mixes topics. */
export const quizStyle = z.enum(["practice", "exam"]);
export type QuizStyle = z.infer<typeof quizStyle>;

/** The kinds of question the quiz master can ask, one tool each. */
export const quizKinds = [
  "choice",
  "number",
  "equation",
  "sketch",
  "label",
  "order",
  "match",
  "short",
  ...workedKinds,
] as const;
export const quizKind = z.enum(quizKinds);
export type QuizKind = z.infer<typeof quizKind>;

/** The subject packs: how a field asks its questions. */
export const quizSubjects = [
  "maths",
  "physics",
  "chemistry",
  "biology",
  "social",
  "economics",
  "law",
  "humanities",
  "computing",
  "logic",
  "general",
] as const;
export const quizSubject = z.enum(quizSubjects);
export type QuizSubject = z.infer<typeof quizSubject>;

const quizAxis = z.object({
  min: z.number(),
  max: z.number(),
  label: z.string().max(60).default(""),
});

/** A graph the quiz master draws: functions of x in LaTeX, and points. */
export const quizGraph = z.object({
  x: quizAxis,
  y: quizAxis,
  curves: z
    .array(
      z.object({ latex: z.string().max(300), label: z.string().max(60).default("") }),
    )
    .max(4)
    .default([]),
  points: z
    .array(
      z.object({ x: z.number(), y: z.number(), label: z.string().max(60).default("") }),
    )
    .max(60)
    .default([]),
});
export type QuizGraph = z.infer<typeof quizGraph>;

/** Something the quiz master shows with a question: an equation, a graph or a diagram (Mermaid). */
export const quizShow = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("equation"), latex: z.string().max(600) }),
  z.object({ kind: z.literal("graph"), graph: quizGraph }),
  z.object({ kind: z.literal("diagram"), mermaid: z.string().max(4000) }),
]);
export type QuizShow = z.infer<typeof quizShow>;

/** What a sketch is drawn on. */
export const quizCanvas = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("blank") }),
  z.object({
    kind: z.literal("axes"),
    x: z.string().max(60).default(""),
    y: z.string().max(60).default(""),
  }),
  z.object({ kind: z.literal("graph"), graph: quizGraph }),
  z.object({ kind: z.literal("diagram"), mermaid: z.string().max(4000) }),
]);
export type QuizCanvas = z.infer<typeof quizCanvas>;

const quizQuestionBase = {
  /** "q1" to "q12", in the order written. */
  id: z.string(),
  /** 1 easier, 2, 3 harder: practice picks the next one by how it is going. */
  level: z.number().int().min(1).max(3),
  /** The part of the request it is on: its topic. */
  part: z.number().int().nonnegative(),
  prompt: z.string(),
  show: z.array(quizShow).max(2),
  /** What the question tests, in a few words. */
  point: z.string(),
  /** One hint; null in an exam rehearsal. */
  hint: z.string().nullable(),
  /** For a part of a longer problem: what its parts are about, and which one this is. */
  problem: z
    .object({
      id: z.string(),
      title: z.string(),
      text: z.string(),
      /** From 0. The parts come after each other. */
      at: z.number().int().nonnegative(),
      of: z.number().int().positive(),
    })
    .nullable()
    .default(null),
};

/** A question as the app sees it: never its answer. Choices, steps and labels come shuffled. */
export const quizMasterQuestion = z.discriminatedUnion("kind", [
  z.object({
    ...quizQuestionBase,
    kind: z.literal("choice"),
    choices: z.array(z.string()).min(2).max(6),
    /** More than one choice is right. */
    multiple: z.boolean(),
  }),
  z.object({ ...quizQuestionBase, kind: z.literal("number"), unit: z.string() }),
  z.object({ ...quizQuestionBase, kind: z.literal("equation") }),
  z.object({ ...quizQuestionBase, kind: z.literal("sketch"), canvas: quizCanvas }),
  z.object({
    ...quizQuestionBase,
    kind: z.literal("label"),
    /** The diagram, its gaps written GAP1, GAP2, … */
    mermaid: z.string(),
    gaps: z.number().int().min(1).max(6),
    labels: z.array(z.string()).min(1).max(9),
  }),
  z.object({
    ...quizQuestionBase,
    kind: z.literal("order"),
    items: z.array(z.string()).min(3).max(7),
  }),
  z.object({
    ...quizQuestionBase,
    kind: z.literal("match"),
    left: z.array(z.string()).min(3).max(6),
    right: z.array(z.string()).min(3).max(6),
  }),
  z.object({ ...quizQuestionBase, kind: z.literal("short") }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.automaton }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.language }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.table }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.proof }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.counterexample }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.symbols }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.reading }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.chart }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.test }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.solution }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.diagram }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.molecule }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.stereo }),
  z.object({ ...quizQuestionBase, ...askedWorkedFields.mechanism }),
]);
export type QuizMasterQuestion = z.infer<typeof quizMasterQuestion>;

/** One topic of a quiz and the material picked for it. Practice has one; an exam up to 8. */
export const quizMasterPart = z.object({
  topic: waypointQuizTopic,
  sources: z.array(waypointQuizSource).max(8).default([]),
});
export type QuizMasterPart = z.input<typeof quizMasterPart>;

/** POST /api/waypoint/quiz-master/plan: write a quiz. */
export const quizMasterPlanRequest = z.object({
  style: quizStyle,
  parts: z.array(quizMasterPart).min(1).max(8),
  /** The kinds the student can answer here: no sketches without a pen or mouse. */
  kinds: z
    .array(quizKind)
    .min(1)
    .max(quizKinds.length)
    // An app that doesn't say can't show the newer kinds.
    .default(quizKinds.filter((kind) => !isWorked({ kind }))),
  language: z.string().trim().min(2).max(35).default("en"),
  /** The degree's name, to pick the subject with the course's. */
  degree: z.string().trim().max(200).default(""),
  /** The course's subject pack, when the student picked one; null picks it from the names. */
  subject: quizSubject.nullable().default(null),
  /** The course's marked work (problem sets, essays, exams): the quiz master won't do it. */
  markedWork: z.array(z.string().trim().min(1).max(200)).max(40).default([]),
});
export type QuizMasterPlanRequest = z.input<typeof quizMasterPlanRequest>;

export const quizMasterPlanResponse = z.object({
  /** The sealed plan: sent back with every answer and question about a question. */
  token: z.string(),
  /** When the token stops working, ISO 8601. */
  expiresAt: z.string(),
  subject: quizSubject,
  questions: z.array(quizMasterQuestion).min(1),
  /** False when the material had too little and the quiz was written from the topics alone. */
  fromMaterial: z.boolean(),
  usedPercent: z.number().int().min(0).max(100),
});
export type QuizMasterPlanResponse = z.infer<typeof quizMasterPlanResponse>;

/**
 * GET /api/primer/material/:project: what a Cursive project or a binder has to draft questions
 * from: its pages, or its readings, by path or title.
 */
export const quizMaterialResponse = z.object({
  app: z.enum(["cursive", "binder"]),
  sources: z.array(
    z.object({
      source: waypointQuizSource,
      title: z.string(),
      /** A page's folder, or a reading's authors and year. */
      detail: z.string(),
    }),
  ),
});
export type QuizMaterialResponse = z.infer<typeof quizMaterialResponse>;

/** How many questions Draft questions can write at once. */
export const QUIZ_DRAFT_COUNTS = [4, 6, 10] as const;

/**
 * POST /api/primer/quiz-drafts (Plus and Pro): proposals for a teacher's quiz, from their own
 * notes in Cursive and readings in Binder. Nothing is stored: the app puts the ones the teacher
 * keeps in the quiz.
 */
export const quizDraftsRequest = z.object({
  topic: waypointQuizTopic,
  sources: z.array(waypointQuizSource).min(1).max(8),
  kinds: z
    .array(teacherQuestionKind)
    .min(1)
    .max(teacherQuestionKinds.length)
    .default(teacherQuestionKinds.filter((kind) => !isWorked({ kind }))),
  count: z.number().int().min(1).max(10).default(6),
  /** The language to write in when the material and the quiz leave it open, as a code: `nl`. */
  language: z.string().trim().min(2).max(35).default("en"),
  /** What the quiz asks already, so it isn't asked twice. */
  asked: z.array(z.string().trim().max(300)).max(100).default([]),
});
export type QuizDraftsRequest = z.input<typeof quizDraftsRequest>;

export const quizDraft = z.object({
  question: teacherQuestion,
  /** The passage it rests on: the source's place in the request, its page and the words. */
  from: z.object({
    source: z.number().int().nonnegative(),
    page: z.number().int().nullable(),
    quote: z.string(),
  }),
});
export type QuizDraft = z.infer<typeof quizDraft>;

export const quizDraftsResponse = z.object({
  drafts: z.array(quizDraft).min(1),
  usedPercent: z.number().int().min(0).max(100),
});
export type QuizDraftsResponse = z.infer<typeof quizDraftsResponse>;

/**
 * 202 from POST /api/primer/quiz, /api/primer/quiz-master/plan, /api/primer/quiz-drafts and
 * /api/waypoint/import with `?respond=async`, and from GET /api/primer/jobs/:id or
 * /api/waypoint/jobs/:id until the answer is there: the model can outlast a proxy's response
 * timeout (Bunny's is 60 s).
 */
export const answerJob = z.object({
  job: z.string(),
  state: z.literal("running"),
});
export type AnswerJob = z.infer<typeof answerJob>;

// Work in the background: anything a model needs longer than about 10 seconds for. An app hands it
// over as one task (POST /api/tasks) and the server does it, also when the app closes. Every app
// lists the account's tasks (GET /api/tasks) and hears of a change by the signal "tasks".
//
// What the model is asked is thrown away once the task is done, and its answers once the person has
// handled the result (DELETE /api/tasks/:id), at the latest TASK_KEEP_DAYS after it ended.

/** What a task does. The apps have the words for each (packages/account-menu/src/task-texts.ts). */
export const taskKind = z.enum([
  "draft-talk",
  "draft-poster",
  "citations",
  "fill",
  "quick-check",
  "practice",
  "exam",
  "questions",
  "cards",
  "syllabus",
  "plan",
  "transcription",
]);
export type TaskKind = z.infer<typeof taskKind>;

/** The apps with tasks. */
export const taskApp = z.enum([...scholarkitApp.options, "primer", "rapport"]);
export type TaskApp = z.infer<typeof taskApp>;

/** How long a result is kept that nobody opened, and work that nothing came of. */
export const TASK_KEEP_DAYS = 7;
/** Tasks of one account that run at a time; the others wait. */
export const TASKS_AT_ONCE = 3;
/** Tasks one account can have, running, waiting and ready. */
export const TASKS_MOST = 50;
/** The most questions to the model in one task: a column of that many entries. */
export const TASK_TURNS_MOST = 1000;

/** Where a result opens. */
export const taskPlace = z.object({
  /** The project in the account. */
  project: z.string().max(64).optional(),
  /** A project that is only on one computer: only the app that started the task can open it. */
  device: z.string().max(64).optional(),
  /** What the app opens inside it: a page, a file or a deck. */
  path: z.string().max(1000).optional(),
});
export type TaskPlace = z.infer<typeof taskPlace>;

/** One question to the assistant's model, as POST /api/assistant/turn asks it. */
export const taskTurn = assistantTurnRequest.omit({ app: true, project: true }).extend({
  /** The answer must have a JSON object in it: asked once more when it has none. */
  json: z.boolean().optional(),
});
export type TaskTurn = z.input<typeof taskTurn>;

/** The routes a task can ask in place of the model: they write their own questions to it. */
export const taskRoute = z.enum([
  "/api/primer/quiz",
  "/api/primer/quiz-master/plan",
  "/api/primer/quiz-drafts",
  "/api/waypoint/import",
]);
export type TaskRoute = z.infer<typeof taskRoute>;

export const taskWork = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("turns"),
    turns: z.array(taskTurn).min(1).max(TASK_TURNS_MOST),
  }),
  z.object({
    kind: z.literal("route"),
    route: taskRoute,
    body: z.record(z.string(), z.unknown()),
  }),
]);
export type TaskWork = z.input<typeof taskWork>;

/**
 * POST /api/tasks: answers 202 with the `taskInfo`, or why it can't start, as a turn does: 403
 * plus_needed, 429 assistant_used_up, 503 assistant_off, 413 too_long. 429 too_many_tasks with
 * TASKS_MOST of them.
 */
export const taskRequest = z.object({
  app: taskApp,
  kind: taskKind,
  /** What it is about, for the list: "Literature review". Empty when there is no name. */
  name: z.string().max(300).default(""),
  place: taskPlace.default({}),
  /** What the app needs to show the result, as it was when the work started. */
  data: z.record(z.string(), z.unknown()).default({}),
  work: taskWork,
});
export type TaskRequest = z.input<typeof taskRequest>;

export const taskProblem = z.object({ code: z.string(), message: z.string() });
export type TaskProblem = z.infer<typeof taskProblem>;

export const taskInfo = z.object({
  id: z.string(),
  app: taskApp,
  kind: taskKind,
  name: z.string(),
  place: taskPlace,
  /**
   * `queued`: waits for its turn. `stopped`: by the person, with some answers in. `failed`:
   * `problem` says why; POST /api/tasks/:id/again goes on where it stopped.
   */
  state: z.enum(["queued", "running", "done", "stopped", "failed"]),
  /** Answers in, of how many. Work that is one long answer counts to 1. */
  done: z.number().int(),
  total: z.number().int(),
  problem: taskProblem.nullable(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  /** The person saw that it ended: no app tells them again (POST /api/tasks/:id/later). */
  later: z.boolean(),
});
export type TaskInfo = z.infer<typeof taskInfo>;

export const tasksResponse = z.object({ tasks: z.array(taskInfo) });
export type TasksResponse = z.infer<typeof tasksResponse>;

/** A turn's answer, a route's answer, or why there is none. */
export const taskAnswer = z.union([
  z.object({ reply: assistantMessage }),
  z.object({ body: z.unknown() }),
  z.object({ problem: taskProblem }),
]);
export type TaskAnswer =
  { reply: AssistantReply } | { body: unknown } | { problem: TaskProblem };

/** GET /api/tasks/:id: the task with its answers, in the order asked; null for one not in yet. */
export const taskResult = taskInfo.extend({
  data: z.record(z.string(), z.unknown()),
  answers: z.array(taskAnswer.nullable()),
});
export type TaskResult = Omit<z.infer<typeof taskResult>, "answers"> & {
  answers: (TaskAnswer | null)[];
};

// Notifications. What happened that an account should hear of (an invite, a comment, a deadline, a
// plan limit) is kept as one list per account, the same in every app (GET /api/notifications). An
// app hears of a new one, and of what was read elsewhere, by the signal "notifications". The
// server writes the words, in the language the app asks for, so every app shows the same. A card,
// a phone push and an email only point at the list: each stays away for what is read already.
// Work in the background is not in it: that has its own tray (tasks).

/** How long a notification is kept. */
export const NOTIFICATION_KEEP_DAYS = 90;
/** Notifications in one answer of the list. */
export const NOTIFICATIONS_PAGE = 30;

/** What a notification is about: the rows of the Notifications page of the account. */
export const notificationGroup = z.enum([
  "comments",
  "sharing",
  "deadlines",
  "classes",
  "sources",
  "sites",
  "plan",
  "account",
  "news",
]);
export type NotificationGroup = z.infer<typeof notificationGroup>;

export const notificationInfo = z.object({
  id: z.string(),
  group: notificationGroup,
  /** What happened, such as `project_invite`. New kinds come without a new version of the apps. */
  kind: z.string(),
  /** The app it is about, for its icon; null for the account's own, which get Scholarkit's. */
  app: z.string().nullable(),
  /** One line that says what happened, with who and where. */
  title: z.string(),
  /** A muted line under it, such as the app and the role. */
  detail: z.string().nullable(),
  /** Someone's own words, such as the start of a comment. */
  quote: z.string().nullable(),
  /**
   * The page that shows it, by its place in Scholarkit (`pageAddress` of the account menu):
   * /polemic/projects/<id>, or /account for the account's. Null when there is nothing to open.
   */
  page: z.string().nullable(),
  /**
   * An invite: `open` can be answered (POST /api/notifications/:id/answer); `gone` was canceled
   * or expired. Null for every other kind.
   */
  invite: z.enum(["open", "accepted", "declined", "gone"]).nullable(),
  read: z.boolean(),
  /** Shows in the list only: no card, no count on the bell. Release news is. */
  quiet: z.boolean(),
  /** The project it is about: an app that has it open shows no card for it. */
  project: z.string().nullable().optional(),
  at: z.iso.datetime(),
});
export type NotificationInfo = z.infer<typeof notificationInfo>;

/**
 * GET /api/notifications?language=&before=: the newest first. `before` is the `at` of the last
 * one of the page before. `unread` counts all of the account's, the quiet ones left out.
 */
export const notificationsResponse = z.object({
  notifications: z.array(notificationInfo),
  unread: z.number().int().nonnegative(),
  more: z.boolean(),
});
export type NotificationsResponse = z.infer<typeof notificationsResponse>;

/** POST /api/notifications/read: these are read, or all of them without `ids`. Answers 204. */
export const notificationsRead = z.object({
  ids: z.array(z.string().max(64)).max(200).optional(),
});
export type NotificationsRead = z.infer<typeof notificationsRead>;

/**
 * POST /api/notifications/:id/answer: accepts or declines the invite of a notification. Answers
 * the notification as it is now; 404 `not_found` when the invite is gone, 403 `wrong_account`
 * for an address that isn't confirmed.
 */
export const notificationAnswer = z.object({ accept: z.boolean() });
export type NotificationAnswer = z.infer<typeof notificationAnswer>;

/**
 * POST /api/notifications/file (signed in): something an app found that the server can't see
 * goes into the account's own list. The server doesn't know which papers someone has, on
 * purpose, so a retraction is found by the app that opens the project; a calendar or a template
 * that changed is found by Waypoint. `key` names the thing: it is told once. Answers 204.
 */
export const notificationFiled = z.object({
  kind: z.enum(["source_retracted", "calendar_changed", "template_updated"]),
  /** The project it was found in. */
  project: z.string().max(64),
  key: z.string().min(1).max(300),
  /** The paper's title, or the calendar's. */
  title: z.string().max(300).optional(),
  /** source_retracted: a retraction, or a notice of concern. */
  notice: z.enum(["retraction", "concern"]).optional(),
  /** template_updated: the course. */
  course: z.string().max(200).optional(),
  /** calendar_changed: how many deadlines were added and moved. */
  added: z.number().int().min(0).max(1000).optional(),
  moved: z.number().int().min(0).max(1000).optional(),
});
export type NotificationFiled = z.infer<typeof notificationFiled>;

/** Where a notification can go besides the list: the columns of the Notifications page. */
export const notificationPlaces = z.object({
  group: notificationGroup,
  /** In the list of the apps, with its card. Null: can't be changed (the account's own). */
  apps: z.boolean().nullable(),
  /** As a push on the account's phones. Null: nothing of this group goes there. */
  phone: z.boolean().nullable(),
  /** As an email. Null: nothing of this group does, or it has its own switch elsewhere. */
  email: z.boolean().nullable(),
});
export type NotificationPlaces = z.infer<typeof notificationPlaces>;

/** `hour`: what is still unread after an hour. `day`: the same, once a day. `now`: at once. */
export const notificationEmailWhen = z.enum(["hour", "day", "now"]);
export type NotificationEmailWhen = z.infer<typeof notificationEmailWhen>;

/** GET /api/notifications/settings (signed in): what the account chose, with the start for the rest. */
export const notificationSettings = z.object({
  groups: z.array(notificationPlaces),
  emailWhen: notificationEmailWhen,
  /** Whether a push names people and projects; off, a phone's lock screen shows neither. */
  pushNames: z.boolean(),
});
export type NotificationSettings = z.infer<typeof notificationSettings>;

/** PUT /api/notifications/settings: only what is sent changes. Answers the settings. */
export const notificationSettingsRequest = z.object({
  groups: z
    .array(
      z.object({
        group: notificationGroup,
        apps: z.boolean().optional(),
        phone: z.boolean().optional(),
        email: z.boolean().optional(),
      }),
    )
    .max(20)
    .optional(),
  emailWhen: notificationEmailWhen.optional(),
  pushNames: z.boolean().optional(),
});
export type NotificationSettingsRequest = z.infer<typeof notificationSettingsRequest>;

/** The longest GET /api/primer/jobs/:id?wait= (or /api/waypoint/jobs/:id) waits: well under a proxy's response timeout. */
export const ANSWER_JOB_WAIT_SECONDS = 25;

/** A student's answer, in the shape of its question; indexes count in the shown order. */
export const quizMasterAnswer = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("choice"),
    picked: z.array(z.number().int().min(0)).max(6),
  }),
  z.object({ kind: z.literal("number"), value: z.number().finite() }),
  z.object({ kind: z.literal("equation"), latex: z.string().trim().max(600) }),
  z.object({
    kind: z.literal("sketch"),
    /** The canvas as a PNG data URL, at most about 1.5 MB. */
    png: z
      .string()
      .max(2_000_000)
      .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/),
  }),
  z.object({
    kind: z.literal("label"),
    /** For each gap, the place of the label put in it, or null. */
    placed: z.array(z.number().int().min(0).nullable()).max(6),
  }),
  z.object({
    kind: z.literal("order"),
    order: z.array(z.number().int().min(0)).max(7),
  }),
  z.object({
    kind: z.literal("match"),
    /** For each left item, the place of the right item matched to it, or null. */
    matched: z.array(z.number().int().min(0).nullable()).max(6),
  }),
  z.object({ kind: z.literal("short"), text: z.string().trim().max(2000) }),
  ...workedAnswers,
]);
export type QuizMasterAnswer = z.infer<typeof quizMasterAnswer>;

/** The right answer, shown after marking: in the answer's shape, or words for sketches and short answers. */
export const quizMasterKey = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("choice"), picked: z.array(z.number().int()) }),
  z.object({
    kind: z.literal("number"),
    value: z.number(),
    unit: z.string(),
    tolerance: z.number(),
  }),
  z.object({ kind: z.literal("equation"), latex: z.string() }),
  z.object({ kind: z.literal("sketch"), text: z.string() }),
  z.object({ kind: z.literal("label"), placed: z.array(z.number().int()) }),
  z.object({ kind: z.literal("order"), order: z.array(z.number().int()) }),
  z.object({ kind: z.literal("match"), matched: z.array(z.number().int()) }),
  z.object({ kind: z.literal("short"), text: z.string() }),
  ...workedKeys,
]);
export type QuizMasterKey = z.infer<typeof quizMasterKey>;

export const quizVerdict = z.enum(["right", "partly", "wrong"]);
export type QuizVerdict = z.infer<typeof quizVerdict>;

/** How an answer was marked: per marking point, why, the right answer and the passage. */
export const quizMasterResult = z.object({
  id: z.string(),
  verdict: quizVerdict,
  points: z.array(z.object({ point: z.string(), met: z.boolean() })),
  /** What was right or went wrong, in a sentence or two. */
  note: z.string(),
  /** Why the right answer is right. */
  why: z.string(),
  key: quizMasterKey,
  /** For an answer the engines checked: what they found. */
  found: workedFound.nullable().default(null),
  /** The passage it rests on: the part, the source's place in that part, its page and the words. */
  from: z
    .object({
      part: z.number().int().nonnegative(),
      source: z.number().int().nonnegative(),
      page: z.number().int().nullable(),
      quote: z.string(),
    })
    .nullable(),
});
export type QuizMasterResult = z.infer<typeof quizMasterResult>;

/** POST /api/waypoint/quiz-master/answer: mark answers; practice sends one, an exam all at the end. */
export const quizMasterAnswerRequest = z.object({
  token: z.string().min(1).max(200_000),
  answers: z
    .array(
      z.object({
        id: z.string().min(1).max(8),
        answer: quizMasterAnswer,
        /** For a part that follows an earlier one: what the student answered there. */
        earlier: quizMasterAnswer.nullable().default(null),
      }),
    )
    .min(1)
    .max(12),
});
export type QuizMasterAnswerRequest = z.input<typeof quizMasterAnswerRequest>;

/** What a drill practices. Its questions are made by code, so it costs no credits. */
export const drillKinds = [
  "tables",
  "arguments",
  "proofs",
  "automata",
  "expressions",
  "deterministic",
  "words",
  "reading",
  "charting",
  "testing",
  "equations",
  "systems",
  "derivatives",
  "integrals",
  "matrices",
  "products",
  "stereocenters",
  "mechanisms",
] as const;
export const drillKind = z.enum(drillKinds);
export type DrillKind = z.infer<typeof drillKind>;

/** POST /api/primer/drills, on every plan: a handful of new questions of one kind. */
export const drillRequest = z.object({
  drill: drillKind,
  level: z.number().int().min(1).max(3).default(1),
  count: z.number().int().min(1).max(5).default(3),
  /** The language of the names in a chart; English without it. */
  language: z.string().max(20).optional(),
});
export type DrillRequest = z.input<typeof drillRequest>;

/** The questions, sealed as the quiz master's. Answers go to POST /api/primer/drills/answer. */
export const drillResponse = z.object({
  token: z.string(),
  expiresAt: z.string(),
  questions: z.array(quizMasterQuestion).min(1),
});
export type DrillResponse = z.infer<typeof drillResponse>;

export const drillAnswerResponse = z.object({ results: z.array(quizMasterResult) });
export type DrillAnswerResponse = z.infer<typeof drillAnswerResponse>;

export const quizMasterAnswerResponse = z.object({
  results: z.array(quizMasterResult),
  usedPercent: z.number().int().min(0).max(100),
});
export type QuizMasterAnswerResponse = z.infer<typeof quizMasterAnswerResponse>;

/** POST /api/waypoint/quiz-master/ask: a question about one question, at most 3 a question. */
export const quizMasterAskRequest = z.object({
  token: z.string().min(1).max(200_000),
  id: z.string().min(1).max(8),
  message: z.string().trim().min(1).max(600),
  /** The exchange so far about this question, oldest first. */
  history: z
    .array(
      z.object({
        role: z.enum(["student", "master"]),
        text: z.string().max(2000),
      }),
    )
    .max(6)
    .default([]),
  /** The student's answer to it, when there is one: needed to look at its mark again. */
  answer: quizMasterAnswer.nullable().default(null),
});
export type QuizMasterAskRequest = z.input<typeof quizMasterAskRequest>;

export const quizMasterAskResponse = z.object({
  /** Empty when the quiz master only tried to change the mark and the passage didn't back it. */
  reply: z.string(),
  /** A new mark, when the quiz master looked again and the material backs the student. */
  remark: quizMasterResult.nullable(),
  usedPercent: z.number().int().min(0).max(100),
});
export type QuizMasterAskResponse = z.infer<typeof quizMasterAskResponse>;

export const waypointImportResponse = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("syllabus"),
    syllabus,
    /** Pages read of a PDF; null for a web page. */
    pages: z.number().int().nullable(),
    /** This month's share of the assistant used after the import, 0 to 100. */
    usedPercent: z.number().int().min(0).max(100),
  }),
  /** A calendar: its text, for the app to read. */
  z.object({ kind: z.literal("calendar"), text: z.string() }),
]);
export type WaypointImportResponse = z.infer<typeof waypointImportResponse>;

// Learning platform sync (Waypoint): the calendar link of Brightspace, Canvas, Moodle or Blackboard,
// fetched by the server (apps/api/src/waypoint-calendar.ts) for the app to read. Every plan.

/** POST /api/waypoint/calendar: a calendar link, https or webcal. */
export const waypointCalendarRequest = z.object({
  url: z.string().trim().min(1).max(4096),
});
export type WaypointCalendarRequest = z.input<typeof waypointCalendarRequest>;

export const waypointCalendarResponse = z.object({
  /** The calendar, as the platform gave it (.ics). */
  text: z.string(),
});
export type WaypointCalendarResponse = z.infer<typeof waypointCalendarResponse>;

// Calendar feed (Waypoint): a degree's deadlines, and its lectures if asked, as a calendar that
// calendar apps subscribe to (apps/api/src/waypoint-feed.ts). Plus and Pro. One feed per degree
// and person; its link has a secret, and Reset makes a new one.

/** GET, POST and DELETE /api/waypoint/feed: the feed of a degree, or none. */
export const waypointFeedRequest = z.object({
  project: z.string().min(1).max(64),
  /** The lectures too, not only the deadlines. */
  lectures: z.boolean().default(false),
  /** What Plan my week planned too, one event a day. Left out, it stays as it was. */
  planned: z.boolean().optional(),
  /** Make a new link: the old one stops working. */
  reset: z.boolean().default(false),
});
export type WaypointFeedRequest = z.input<typeof waypointFeedRequest>;

export const waypointFeedResponse = z.object({
  feed: z
    .object({
      /** The https link calendar apps subscribe to. */
      url: z.string(),
      /** The same, as webcal://, which opens the calendar app. */
      webcal: z.string(),
      lectures: z.boolean(),
      planned: z.boolean(),
    })
    .nullable(),
  /** Whether the plan has the feed (Plus and Pro). */
  allowed: z.boolean(),
});
export type WaypointFeedResponse = z.infer<typeof waypointFeedResponse>;

// Monday email (Waypoint): GET /api/waypoint/week?project=…, POST /api/waypoint/week.
export const waypointWeekRequest = z.object({
  project: z.string().min(1).max(64),
  on: z.boolean(),
  /** The browser's IANA time zone: the email comes on Monday at 07:00 there. */
  timeZone: z.string().trim().min(1).max(64),
});
export type WaypointWeekRequest = z.input<typeof waypointWeekRequest>;

export const waypointWeekResponse = z.object({
  on: z.boolean(),
  /** Whether the plan has it: Plus and Pro. */
  allowed: z.boolean(),
  /** Where it goes: the account's address. */
  email: z.string(),
});
export type WaypointWeekResponse = z.infer<typeof waypointWeekResponse>;

// Degrees on the web home (Waypoint): GET /api/waypoint/degrees?today=YYYY-MM-DD. Every degree the
// caller can open, with its years, where today falls and the deadlines of the next two weeks, read
// from the degree's files the way the feed is (apps/api/src/waypoint-degrees.ts).
/** How many days the dashboard looks ahead for deadlines, today included. */
export const COMING_UP_DAYS = 14;

export const waypointDegreesQuery = z.object({
  /** The reader's own day: the year it falls in, and the deadlines from there on. */
  today: day,
});
export type WaypointDegreesQuery = z.input<typeof waypointDegreesQuery>;

export const waypointDegree = z.object({
  project: projectInfo,
  /** First year first. */
  years: z.array(
    z.object({
      /** Its folder: `?year=<folder>` opens the degree on it. */
      folder: z.string(),
      name: z.string(),
      /** YYYY-MM-DD */
      starts: z.string(),
      ends: z.string(),
      courses: z.number().int().nonnegative(),
      /** Whether today falls in it. */
      now: z.boolean(),
    }),
  ),
  /** The year Waypoint opens on: the one today falls in, else the next, else the last. Null without years. */
  current: z
    .object({
      folder: z.string(),
      /** The period today falls in, or null: between periods, or a year without them. */
      period: z.string().nullable(),
      /** The week of that period, or of the year, today falls in; null when today is outside the year. */
      week: z.number().int().positive().nullable(),
    })
    .nullable(),
  /**
   * Deadlines from today on, for COMING_UP_DAYS days, that aren't handed in, soonest first.
   */
  deadlines: z.array(
    z.object({
      title: z.string(),
      course: z.string(),
      kind: z.enum(["exam", "hand-in", "presentation"]),
      /** YYYY-MM-DD */
      due: z.string(),
      /** HH:MM, or null for the whole day. */
      time: z.string().nullable(),
    }),
  ),
});
export type WaypointDegree = z.infer<typeof waypointDegree>;

export const waypointDegreesResponse = z.object({ degrees: z.array(waypointDegree) });
export type WaypointDegreesResponse = z.infer<typeof waypointDegreesResponse>;

// ---------- Primer: cards, review and practice ----------
//
// Primer is the tutor app: practice and exam rehearsals (the quiz master, also under
// /api/primer/quiz…), and cards reviewed with spaced repetition. Cards are kept in the account,
// in decks; a deck may belong to a course of a Waypoint degree. Cards are free on every plan.

/** The most cards one person keeps, over all their decks. */
export const PRIMER_MOST_CARDS = 50_000;
/** The most decks one person keeps. */
export const PRIMER_MOST_DECKS = 500;

/**
 * How Primer schedules cards: ts-fsrs's DefaultScheduler with these options, on the server and in
 * the apps' previews of the four buttons alike. Again sends a card back for 10 minutes.
 */
export const PRIMER_SCHEDULER = {
  enableFuzz: false,
  enableShortTerm: true,
  learningSteps: ["1m", "10m"],
  relearningSteps: ["10m"],
  allowModelOverride: false,
} as const;

/** A deck: the cards of a course, or of anything else (a language's words). */
export const primerDeck = z.object({
  id: z.string(),
  name: z.string(),
  /** The Waypoint degree (its project id) and course file the deck is for, or null for neither. */
  degree: z.string().nullable(),
  course: z.string().nullable(),
  /** Its cards, those reviewed before and due now, and those never reviewed (not suspended). */
  cards: z.number().int().nonnegative(),
  due: z.number().int().nonnegative(),
  new: z.number().int().nonnegative(),
  /** ISO 8601 */
  createdAt: z.string(),
});
export type PrimerDeck = z.infer<typeof primerDeck>;

export const primerDecksResponse = z.object({ decks: z.array(primerDeck) });
export type PrimerDecksResponse = z.infer<typeof primerDecksResponse>;

/** POST /api/primer/decks: a new deck. */
export const primerDeckRequest = z.object({
  name: z.string().trim().min(1).max(120),
  degree: z.string().min(1).max(64).nullable().default(null),
  course: z.string().trim().min(1).max(1024).nullable().default(null),
});
export type PrimerDeckRequest = z.input<typeof primerDeckRequest>;

/** PATCH /api/primer/decks/:id: renames a deck. */
export const primerDeckUpdate = z.object({ name: z.string().trim().min(1).max(120) });
export type PrimerDeckUpdate = z.input<typeof primerDeckUpdate>;

/** Where a card came from, as the card shows it. */
export const primerCardSource = z.object({
  kind: z.enum([
    "practice",
    "binder",
    "cursive",
    "written",
    "drafted",
    "anki",
    "template",
  ]),
  /** As shown: "Your notes on Lecture 5", "Field (2018), p. 312". */
  label: z.string().trim().max(300).default(""),
  /** The words of the material it rests on. */
  quote: z.string().trim().max(2000).default(""),
  /** The Binder item or Cursive page it came from, to open it from the card. */
  link: z
    .object({
      app: z.enum(["binder", "cursive"]),
      project: z.string().min(1).max(64),
      /** The item's or page's path in its project, as the apps open it: `items/Field 2018.md`. */
      file: z.string().min(1).max(1024),
      /** The page of a PDF, when it is one. */
      page: z.number().int().positive().nullable().default(null),
    })
    .nullable()
    .default(null),
  /** The AI app that added it through the MCP server, by name. */
  addedBy: z.string().trim().max(100).optional(),
});
export type PrimerCardSource = z.infer<typeof primerCardSource>;

/** Where a card is in learning it. */
export const primerCardState = z.enum(["new", "learning", "review", "relearning"]);
export type PrimerCardState = z.infer<typeof primerCardState>;

export const primerCard = z.object({
  id: z.string(),
  deck: z.string(),
  /** Markdown, with $…$ for maths. */
  front: z.string(),
  back: z.string(),
  /** The topic of the course it is on, by name, or null. */
  topic: z.string().nullable(),
  source: primerCardSource.nullable(),
  state: primerCardState,
  /** When it is next due, ISO 8601. */
  due: z.string(),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  /** How long it is remembered for, in days: how well it is known. */
  stability: z.number().nonnegative(),
  /** ISO 8601, or null before its first review. */
  lastReview: z.string().nullable(),
  /** Left out of review until it is taken back. */
  suspended: z.boolean(),
  createdAt: z.string(),
  /**
   * The scheduler's whole card, as ts-fsrs keeps it (times as ISO strings), for the apps to show
   * what each button would do; null before the first review.
   */
  memory: z.record(z.string(), z.unknown()).nullable(),
});
export type PrimerCard = z.infer<typeof primerCard>;

/** A card to add. */
export const primerCardInput = z.object({
  front: z.string().trim().min(1).max(4000),
  back: z.string().trim().max(8000).default(""),
  topic: z.string().trim().min(1).max(200).nullable().default(null),
  source: primerCardSource.nullable().default(null),
});
export type PrimerCardInput = z.input<typeof primerCardInput>;

/** POST /api/primer/cards: adds cards to a deck. */
export const primerCardsRequest = z.object({
  deck: z.string().min(1).max(64),
  cards: z.array(primerCardInput).min(1).max(1000),
});
export type PrimerCardsRequest = z.input<typeof primerCardsRequest>;

/** GET /api/primer/cards: a deck's cards, or the cards due now over every deck. */
export const primerCardsQuery = z.object({
  deck: z.string().min(1).max(64).optional(),
  /** "true": only the cards due now, new ones too, soonest first, without suspended ones. */
  due: z.enum(["true", "false"]).default("false"),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
  /** The id of the last card of the previous page. */
  after: z.string().min(1).max(64).optional(),
});
export type PrimerCardsQuery = z.input<typeof primerCardsQuery>;

export const primerCardsResponse = z.object({
  cards: z.array(primerCard),
  /** The `after` of the next page, or null on the last. */
  next: z.string().nullable(),
});
export type PrimerCardsResponse = z.infer<typeof primerCardsResponse>;

/** PATCH /api/primer/cards/:id: changes a card. */
export const primerCardUpdate = z
  .object({
    front: z.string().trim().min(1).max(4000),
    back: z.string().trim().max(8000),
    topic: z.string().trim().min(1).max(200).nullable(),
    deck: z.string().min(1).max(64),
    suspended: z.boolean(),
  })
  .partial()
  .refine((change) => Object.keys(change).length > 0, "Nothing to change.");
export type PrimerCardUpdate = z.input<typeof primerCardUpdate>;

/** How a review went: the four buttons. */
export const primerRating = z.enum(["again", "hard", "good", "easy"]);
export type PrimerRating = z.infer<typeof primerRating>;

/**
 * POST /api/primer/reviews: reviews done, oldest first. A phone sends what it did offline once
 * it is back; a review older than its card's last one is skipped.
 */
export const primerReviewsRequest = z.object({
  reviews: z
    .array(
      z.object({
        card: z.string().min(1).max(64),
        rating: primerRating,
        /** When it was done, ISO 8601. */
        at: z.iso.datetime({ offset: true }),
      }),
    )
    .min(1)
    .max(1000),
});
export type PrimerReviewsRequest = z.input<typeof primerReviewsRequest>;

export const primerReviewsResponse = z.object({
  /** The cards as they are after the reviews. */
  cards: z.array(primerCard),
  /** Reviews left out: of a card that is gone, or older than its last review. */
  skipped: z.number().int().nonnegative(),
});
export type PrimerReviewsResponse = z.infer<typeof primerReviewsResponse>;

/** GET /api/primer/stats: the last days of review, in the person's time zone. */
export const primerStatsQuery = z.object({
  days: z.coerce.number().int().min(1).max(90).default(7),
  timeZone: z.string().min(1).max(64).default("UTC"),
});
export type PrimerStatsQuery = z.input<typeof primerStatsQuery>;

export const primerStatsResponse = z.object({
  /** One per day, oldest first, today last. */
  days: z.array(
    z.object({
      /** YYYY-MM-DD */
      day: z.string(),
      reviewed: z.number().int().nonnegative(),
      /** Reviews not answered with Again. */
      remembered: z.number().int().nonnegative(),
    }),
  ),
  /** Over every deck, now. */
  due: z.number().int().nonnegative(),
  new: z.number().int().nonnegative(),
  cards: z.number().int().nonnegative(),
});
export type PrimerStatsResponse = z.infer<typeof primerStatsResponse>;

// ---------- The dashboard's widgets ----------
//
// What the dashboard (app.<domain>/) shows on top of the study plans and projects, one card per
// widget (apps/api/src/dashboard.ts). The deadlines come with the study plans, from
// GET /api/waypoint/degrees, the courses someone takes from GET /api/students, and the rest from
// GET /api/dashboard.

/** The widgets, in the order they show until someone changes it. */
export const DASHBOARD_WIDGETS = [
  /** Waypoint: what is due in the next two weeks. */
  "deadlines",
  /** Courses: what teachers gave, and what they gave back. */
  "courses",
  /** Primer: the last seven days, and the cards to review. */
  "practice",
  /** Primer: what a teacher's classes handed in that waits for a grade. */
  "grading",
  /** Polemic: reviewers' open comments. */
  "comments",
  /** Rapport: transcripts to check. */
  "transcripts",
  /** A feature of one of the apps, another one every hour (apps/account/lib/highlights.ts). */
  "highlight",
] as const;
export const dashboardWidget = z.enum(DASHBOARD_WIDGETS);
export type DashboardWidget = z.infer<typeof dashboardWidget>;

/** PUT /api/dashboard/widgets: body and answer. */
export const dashboardLayout = z.object({
  /** Every widget, hidden ones too, first shown first. */
  order: z.array(dashboardWidget).max(50),
  hidden: z.array(dashboardWidget).max(50),
});
export type DashboardLayout = z.infer<typeof dashboardLayout>;

/**
 * A stored layout as this version knows it: widgets it doesn't know are left out, and ones added
 * since come last.
 */
export function dashboardLayoutOf(stored: unknown): DashboardLayout {
  const { order, hidden } = (stored ?? {}) as { order?: unknown; hidden?: unknown };
  const known = (list: unknown) =>
    DASHBOARD_WIDGETS.filter((widget) => Array.isArray(list) && list.includes(widget));
  const placed = Array.isArray(order) ? order : [];
  const listed = known(placed).sort((a, b) => placed.indexOf(a) - placed.indexOf(b));
  return {
    order: [
      ...listed,
      ...DASHBOARD_WIDGETS.filter((widget) => !listed.includes(widget)),
    ],
    hidden: known(hidden),
  };
}

/** GET /api/dashboard?timeZone=Europe/Amsterdam: the time zone Primer's days are counted in. */
export const dashboardQuery = z.object({
  timeZone: z.string().min(1).max(64).default("UTC"),
});

export const dashboardResponse = z.object({
  layout: dashboardLayout,
  // Each of these is null when it couldn't be read, so one that fails leaves the others.
  practice: primerStatsResponse.nullable(),
  /** The assignments with work that waits for a grade: `total` pieces of work, the longest waiting first. */
  grading: z
    .object({
      total: z.number().int().nonnegative(),
      work: z.array(
        z.object({
          /** The class's share of the assignment: /to-grade/<share> in Primer. */
          share: z.string(),
          title: z.string(),
          class: z.string().nullable(),
          toGrade: z.number().int().positive(),
        }),
      ),
    })
    .nullable(),
  /**
   * Comments others left on a review page that aren't resolved, in the Polemic projects the
   * caller can change: `total` in `projects` projects, and the newest of them.
   */
  comments: z
    .object({
      total: z.number().int().nonnegative(),
      projects: z.number().int().nonnegative(),
      latest: z.array(
        z.object({
          id: z.string(),
          project: z.object({ id: z.string(), name: z.string() }),
          author: z.string(),
          /** The start of a long one. */
          text: z.string(),
          createdAt: z.iso.datetime(),
        }),
      ),
    })
    .nullable(),
  /** Rapport's transcripts that wait to be checked, and the newest of them. */
  transcripts: z
    .object({
      total: z.number().int().nonnegative(),
      latest: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          seconds: z.number().int().nonnegative(),
        }),
      ),
    })
    .nullable(),
});
export type DashboardResponse = z.infer<typeof dashboardResponse>;

// ---------- Study plan templates (Waypoint) ----------
//
// A teacher publishes courses or years of a study plan as a template, at
// <SITES_URL>/@<username>/<slug>; students add what they need to their own study plan
// (apps/api/src/waypoint-templates.ts, packages/degree/src/template.ts). Free on every plan.

/** The most a template's files may hold together, in characters. */
export const WAYPOINT_TEMPLATE_MOST_CHARS = 2_000_000;
/** The most files a template may have. */
export const WAYPOINT_TEMPLATE_MOST_FILES = 400;
/** The most templates one account may publish. */
export const WAYPOINT_TEMPLATE_MOST = 100;

/** A file's path in a template: a folder and a Markdown file, or template.md. */
const templatePath = z
  .string()
  .min(1)
  .max(300)
  .refine(
    (path) =>
      !path.startsWith("/") &&
      !path.split("/").some((part) => part === "" || part === "." || part === "..") &&
      path.split("/").length <= 2 &&
      /\.md$/i.test(path),
    "Not a template file",
  );

export const waypointTemplateFiles = z
  .record(templatePath, z.string().max(WAYPOINT_TEMPLATE_MOST_CHARS))
  .refine(
    (files) => Object.keys(files).length <= WAYPOINT_TEMPLATE_MOST_FILES,
    "Too many files",
  )
  .refine(
    (files) =>
      Object.values(files).reduce((sum, text) => sum + text.length, 0) <=
      WAYPOINT_TEMPLATE_MOST_CHARS,
    "Too large",
  )
  .refine((files) => "template.md" in files, "A template needs its template.md");
export type WaypointTemplateFiles = z.infer<typeof waypointTemplateFiles>;

/** One change between two versions, as Waypoint lists it for the teacher (diffTemplates). */
export const waypointTemplateChange = z.object({
  course: z.string().max(300),
  courseTitle: z.string().max(300),
  kind: z.enum(["deadline", "item", "topic"]).nullable(),
  id: z.string().max(40),
  title: z.string().max(300),
  change: z.enum(["new", "moved", "removed", "changed"]),
  from: z
    .object({ day: z.string().max(10), time: z.string().max(5).nullable() })
    .optional(),
  to: z
    .object({ day: z.string().max(10), time: z.string().max(5).nullable() })
    .optional(),
  fields: z.array(z.string().max(40)).max(20).optional(),
});
export type WaypointTemplateChange = z.infer<typeof waypointTemplateChange>;

/** POST /api/waypoint/templates: publishes a template's first version. */
export const waypointTemplatePublish = z.object({
  /** The teacher's study plan it is made from. */
  project: z.string().min(1).max(64),
  /** Its courses in the template, by path. */
  courses: z.array(z.string().min(1).max(300)).min(1).max(200),
  slug: siteSlug,
  name: z.string().trim().min(1).max(120),
  for: z.string().trim().max(300).default(""),
  includeNotes: z.boolean().default(false),
  primerDeck: z.string().min(1).max(64).nullable().default(null),
  files: waypointTemplateFiles,
});
export type WaypointTemplatePublish = z.input<typeof waypointTemplatePublish>;

/** POST /api/waypoint/templates/:id/versions: publishes changes as the next version. */
export const waypointTemplateVersionRequest = z.object({
  /** The version the changes were made against: refused when it is no longer the newest. */
  after: z.number().int().min(1),
  courses: z.array(z.string().min(1).max(300)).min(1).max(200),
  name: z.string().trim().min(1).max(120),
  for: z.string().trim().max(300).default(""),
  includeNotes: z.boolean().default(false),
  primerDeck: z.string().min(1).max(64).nullable().default(null),
  files: waypointTemplateFiles,
  changes: z.array(waypointTemplateChange).max(2000).default([]),
  note: z.string().trim().max(1000).default(""),
});
export type WaypointTemplateVersionRequest = z.input<
  typeof waypointTemplateVersionRequest
>;

/** A template of one's own, as Waypoint lists them. */
export const waypointTemplate = z.object({
  id: z.string(),
  slug: z.string(),
  /** "@a-jansen/cog-neuro": how the public routes and Waypoint's links name it. */
  address: z.string(),
  url: z.string(),
  name: z.string(),
  for: z.string(),
  project: z.string().nullable(),
  courses: z.array(z.string()),
  includeNotes: z.boolean(),
  primerDeck: z.string().nullable(),
  version: z.number().int(),
  adds: z.number().int(),
  publishedAt: z.string(),
  /** Its versions, newest first, without their files. */
  versions: z.array(
    z.object({
      version: z.number().int(),
      publishedAt: z.string(),
      note: z.string(),
      changes: z.number().int(),
    }),
  ),
});
export type WaypointTemplate = z.infer<typeof waypointTemplate>;

export const waypointTemplatesResponse = z.object({
  templates: z.array(waypointTemplate),
  /** Where a new template's address starts: "https://scholark.it/@a-jansen/". */
  baseUrl: z.string(),
  /** The teacher's courses (courses.ts) that follow a course of a study plan. */
  courses: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      project: z.string(),
      /** The course's file in the study plan. */
      path: z.string(),
    }),
  ),
});
export type WaypointTemplatesResponse = z.infer<typeof waypointTemplatesResponse>;

/** GET /api/waypoint/templates/@<username>/<slug>?version=&since=: a template, to anyone. */
export const waypointTemplateQuery = z.object({
  /** A version to get; the newest without it. */
  version: z.coerce.number().int().min(1).optional(),
  /** The changes of every version after this one come along. */
  since: z.coerce.number().int().min(0).optional(),
});
export type WaypointTemplateQuery = z.input<typeof waypointTemplateQuery>;

export const waypointTemplatePublic = z.object({
  /** Its address, as scholark.it/@a-jansen/cog-neuro: what a course remembers it by. */
  source: z.string(),
  url: z.string(),
  name: z.string(),
  for: z.string(),
  by: z.object({ name: z.string(), username: z.string() }),
  /** The version these files are, and the newest. */
  version: z.number().int(),
  newest: z.number().int(),
  publishedAt: z.string(),
  files: z.record(z.string(), z.string()),
  /** Its Primer deck's cards, when it has one. */
  cards: z.number().int(),
  /** The versions after `since`, oldest first, with what changed and the teacher's note. */
  versions: z.array(
    z.object({
      version: z.number().int(),
      publishedAt: z.string(),
      note: z.string(),
      changes: z.array(waypointTemplateChange),
    }),
  ),
});
export type WaypointTemplatePublic = z.infer<typeof waypointTemplatePublic>;

/** POST /api/waypoint/templates/@<username>/<slug>/deck: a copy of the template's Primer deck. */
export const waypointTemplateDeckRequest = z.object({
  /** The study plan (its project id) and course file the copy is for, or null for neither. */
  degree: z.string().min(1).max(64).nullable().default(null),
  course: z.string().trim().min(1).max(1024).nullable().default(null),
});
export type WaypointTemplateDeckRequest = z.input<typeof waypointTemplateDeckRequest>;

export const waypointTemplateDeckResponse = z.object({
  /** The caller's new deck. */
  deck: z.string(),
  name: z.string(),
  cards: z.number().int().nonnegative(),
});
export type WaypointTemplateDeckResponse = z.infer<typeof waypointTemplateDeckResponse>;
export * from "./student-list.js";
