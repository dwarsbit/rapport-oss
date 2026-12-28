import { fromBase64, toBase64 } from "./project-doc";
import { t } from "@scholarkit/i18n";
import type { LookedUpWork, LookupKind, PaperSearch } from "../references/lookup";
import type { BinderCheck, BinderWork, CitableBinder } from "../references/binders";

/**
 * The Scholarkit server, as the apps use it: the account, the account's
 * projects of one app, a project's document, its files and its history.
 * Cursive and Binder each extend it with what only they ask for.
 *
 * In the browser an app runs on the server's own origin and the session
 * cookie signs requests in. A desktop app sends them through its own
 * transport, which adds the account's token.
 */
export interface Account {
  id: string;
  name: string;
  email: string;
  /** The plan: free, plus or pro. A server from before plans leaves it out. */
  plan?: string;
  /** The photo from Google, Apple or Microsoft sign-in; null for email accounts. */
  image?: string | null;
}

/** GET /api/usage: what the signed-in account uses of its plan. */
export interface Usage {
  plan?: string;
  storage: { usedBytes: number; limitBytes: number };
  /** The share of today's compile time used, 0 to 100. */
  compile: { usedPercent: number; resetsAt?: string };
  /** limit is null: unlimited. */
  reviewLinks: { count: number; limit: number | null };
  /** The share of the month's assistant use on our model, 0 to 100; null on Free. Older servers leave it out. */
  assistant?: {
    usedPercent: number;
    resetsAt: string;
    /** AI credits: this month's, what is left of them, and extra credits bought. Older servers leave it out. */
    credits?: {
      perMonth: number;
      monthLeft: number;
      extra: number;
      extraEndsAt?: string | null;
    };
  } | null;
}

/**
 * Where the assistant works, for its memory: a project in the account, or a desktop folder by the
 * id the app keeps in it. Neither: the app alone.
 */
export interface MemoryPlace {
  project?: string;
  folder?: string;
}

/** A memory setting: on, off, or the same as the level above. */
export type MemorySetting = "on" | "off" | "follow";

/** GET /api/assistant/memory/settings: the switches that decide whether the assistant remembers. */
export interface MemorySettings {
  /** Plus and Pro have memory. */
  planAllows: boolean;
  /** The account's switch. */
  account: boolean;
  app: MemorySetting | null;
  project: MemorySetting | null;
  /** Whether the assistant remembers here, all of them taken together. */
  on: boolean;
}

/** GET /api/assistant/memory/context: the notes for the system message, as the assistant package reads them. */
export interface MemoryNotes {
  on: boolean;
  you: { id: string; note: string }[];
  app: { id: string; note: string }[];
  project: { id: string; note: string }[];
}

/** The app a project belongs to on the server. */
export type ProjectApp = "polemic" | "cursive" | "binder" | "waypoint";

export interface ServerProject {
  id: string;
  name: string;
  role: "owner" | "editor" | "commenter" | "viewer";
  /** `photo`: the owner's profile photo; missing from older servers. */
  owner: { id: string; name: string; photo?: string | null };
  writable: boolean;
  /** Where it was made; missing from older servers. */
  source?: "desktop" | "linked" | "online";
  updatedAt: string;
  /** The team the caller has the project through, when it isn't theirs and they weren't invited. */
  team?: { id: string; name: string };
  /**
   * What the teams the project is shared with allow, the strictest of each. Missing for a project
   * no team shares, and from older servers.
   */
  policies?: ProjectPolicies;
}

/** What a team asks of the projects shared with it. */
export interface ProjectPolicies {
  /** "ours": any AI; "own": the person's own key or their computer; "local": their computer only. */
  ai: "ours" | "own" | "local" | "off";
  reviewLinks: "allowed" | "off";
  reviewLinkDays: number | null;
  publishing: boolean;
  outsideSharing: "allowed" | "read_only" | "off";
}

/** What someone invited can do: Polemic's projects use commenter, Cursive's and Binder's viewer. */
export type ShareRole = "editor" | "commenter" | "viewer";

/** Someone the owner invited, who accepted. */
export interface Member {
  userId: string;
  name: string;
  /** Only the owner sees members' addresses. */
  email?: string;
  /** Their profile photo; missing from older servers. */
  photo?: string | null;
  role: ShareRole;
  addedAt: string;
}

/** An invite that wasn't accepted yet. */
export interface Invite {
  id: string;
  email: string;
  role: ShareRole;
  createdAt: string;
  expiresAt: string;
}

/** A team a project is shared with: everyone in it gets the role. */
export interface ProjectTeam {
  id: string;
  name: string;
  role: ShareRole;
  memberCount: number;
}

/** Who is in a project besides its owner; invites only for the owner. */
export interface People {
  members: Member[];
  invites: Invite[];
  /** The teams the project is shared with; missing from older servers. */
  teams?: ProjectTeam[];
  /** For the owner: the teams they are in that the project can be shared with now. */
  shareTeams?: { id: string; name: string }[];
  /** For the owner: whether their plan lets them invite someone else. Missing: yes. */
  canInvite?: boolean;
  /**
   * For the owner: members and open invites together, and how many the plan allows (0 on Free,
   * 2 on Plus, null: no limit). Missing from older servers.
   */
  people?: { count: number; limit: number | null };
}

/** `noticesResponse` in @scholarkit/contracts. */
export interface PaperNotices {
  notices: {
    key: string;
    kind: "retracted" | "concern";
    date: string;
    reasons: string[];
    notice: string;
  }[];
  current: string;
}

/** What someone reports from inside an app (`appReportRequest` in @scholarkit/contracts). */
export type AppReport =
  | {
      about: "answer";
      app: "binder" | "cursive";
      reason: string;
      details: string;
      question: string;
      answer: string;
    }
  | { about: "project"; project: string; reason: string; details: string };

/** An answer the server gave that isn't success, with its message for the reader. */
export class ServerError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** The rest of the server's answer, such as the team of a 403 "two_step_required". */
    readonly detail: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** What a person reads when the server's answer has no message, as a proxy's error page. */
export function failedMessage(status: number): string {
  if (status === 504 || status === 524)
    return t("This took too long. Try again in a minute.");
  if (status >= 500)
    return t("Something went wrong on our side. Try again in a minute.");
  return t("The server answered {status}.", { status });
}

/** How long a job is asked about without a connection before giving up. */
const JOB_OFFLINE_MS = 60_000;

/** How long the server may hold one question about a job: well under a proxy's timeout. */
const JOB_WAIT_SECONDS = 25;

/** Whether an answer is a job the server is still at work on (`answerJob` in the contracts). */
function isJob(answer: unknown): answer is { job: string } {
  return (
    typeof answer === "object" &&
    answer !== null &&
    "job" in answer &&
    (answer as { state?: unknown }).state === "running"
  );
}

/**
 * Where the account explains a 403 "two_step_required": a team the project is shared with asks
 * for two-step verification, and this sign-in didn't use it. Null for any other answer.
 */
export function twoStepAddress(error: unknown): string | null {
  if (!(error instanceof ServerError) || error.code !== "two_step_required")
    return null;
  const team = error.detail.team as { name?: unknown } | undefined;
  const query = new URLSearchParams();
  if (typeof team?.name === "string") query.set("team", team.name);
  if (error.detail.providersCount === true) query.set("providers", "1");
  const search = query.toString();
  return `/two-step-required${search ? `?${search}` : ""}`;
}

export interface Answer {
  status: number;
  body: string;
}

export type Body = { json: unknown } | { bytes: Uint8Array; type?: string } | undefined;

/** Sends one request to the server's API and returns its status and body. */
export type Transport = (method: string, path: string, body?: Body) => Promise<Answer>;

/**
 * A fetch on a transport, for code that speaks fetch, such as the assistant's turns: the phone
 * apps reach the server through the app, which adds the account's token. The answer comes
 * whole, not streamed.
 */
export function transportFetch(
  send: Transport,
  contentType = "text/event-stream",
): typeof fetch {
  return async (input, init) => {
    const path =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.pathname + input.search
          : input.url;
    const text = typeof init?.body === "string" ? init.body : null;
    const answer = await send(
      init?.method ?? "GET",
      path,
      text === null ? undefined : { json: JSON.parse(text) as unknown },
    );
    return new Response(answer.body || null, {
      status: answer.status,
      headers: { "content-type": contentType },
    });
  };
}

/** The browser's transport: same origin, signed in by the session cookie. */
export const browserTransport: Transport = async (method, path, body) => {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body
        ? {
            "content-type":
              "json" in body
                ? "application/json"
                : (body.type ?? "application/octet-stream"),
          }
        : undefined,
      body: body
        ? "json" in body
          ? JSON.stringify(body.json)
          : (body.bytes as BufferSource)
        : undefined,
    });
  } catch {
    throw new ServerError(
      0,
      "offline",
      t("The server can't be reached. Check your connection."),
    );
  }
  return { status: response.status, body: await response.text() };
};

/** Who hears that the server answered a request with "not signed in" (401). */
const signedOutListeners = new Set<() => void>();

/**
 * Calls `listener` each time the server says a request wasn't signed in, so an app that thought
 * it was can show its sign-in right away. Returns how to stop listening.
 */
export function onNotSignedIn(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => void signedOutListeners.delete(listener);
}

/** The apps that told the server of their first real step this session. */
const reportedActivation = new Set<string>();

export class AccountServer {
  constructor(
    protected readonly send: Transport,
    /** The app whose projects this client lists and makes. */
    readonly app: ProjectApp,
    /** What a request says when nobody is signed in. */
    private readonly signInFirst = t("Sign in to your account first."),
  ) {}

  protected async call<T>(method: string, path: string, body?: Body): Promise<T> {
    const answer = await this.send(method, path, body);
    let parsed: unknown = null;
    try {
      parsed = answer.body ? JSON.parse(answer.body) : null;
    } catch {
      // Not the API's JSON: a proxy's error page, for one.
    }
    if (answer.status >= 200 && answer.status < 300) return parsed as T;
    if (answer.status === 401) for (const listener of signedOutListeners) listener();
    const error = parsed as { error?: string; code?: string; message?: string } | null;
    const fallback =
      answer.status === 401 ? this.signInFirst : failedMessage(answer.status);
    const failure = new ServerError(
      answer.status,
      error?.error ?? error?.code ?? "error",
      typeof error?.message === "string" && error.message ? error.message : fallback,
      parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {},
    );
    // In the browser the account's page explains what to do; the desktop app shows the message.
    const address = this.send === browserTransport ? twoStepAddress(failure) : null;
    if (address && typeof window !== "undefined") window.location.assign(address);
    throw failure;
  }

  /**
   * A POST whose answer takes the model a while, as a job: that can outlast a proxy's timeout, so
   * the server answers at once and is asked at `${jobs}/:id` until the answer is there. An older
   * server answers in the request itself.
   */
  protected async callAsJob<T>(
    path: string,
    request: object,
    jobs: string,
  ): Promise<T> {
    let answer = await this.call<T | { job: string }>("POST", `${path}?respond=async`, {
      json: request,
    });
    let offlineSince: number | null = null;
    while (isJob(answer)) {
      try {
        answer = await this.call<T | { job: string }>(
          "GET",
          `${jobs}/${encodeURIComponent(answer.job)}?wait=${JOB_WAIT_SECONDS}`,
        );
        offlineSince = null;
      } catch (error) {
        // A moment without a connection: ask again, the server keeps the answer an hour.
        if (!(error instanceof ServerError) || error.status !== 0) throw error;
        offlineSince ??= Date.now();
        if (Date.now() - offlineSince > JOB_OFFLINE_MS) throw error;
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }
    return answer;
  }

  /**
   * Retractions and expressions of concern (POST /api/lookup/notices) of the papers whose
   * hash starts like one of these, as the reference check asks for them.
   */
  paperNotices(prefixes: string[]): Promise<PaperNotices> {
    return this.call("POST", "/api/lookup/notices", { json: { prefixes } });
  }

  /**
   * Missing DOIs and published versions (POST /api/lookup/references), for a few works at a
   * time: the shapes are `referencesRequest` and `referencesResponse` in @scholarkit/contracts.
   */
  findReferences<Answer>(question: object): Promise<Answer> {
    return this.call("POST", "/api/lookup/references", { json: question });
  }

  /**
   * Sends a message to Scholarkit support (POST /api/support): from the account when signed in,
   * else with the address in it. Throws a ServerError with the message to show.
   */
  async contactSupport(message: object): Promise<void> {
    await this.call("POST", "/api/support", { json: message });
  }

  /** Rate your experience (POST /api/feedback), signed in. Throws a ServerError to show. */
  async rateExperience(feedback: object): Promise<void> {
    await this.call("POST", "/api/feedback", { json: feedback });
  }

  /**
   * Reports an answer of the assistant or a project shared with the account (POST
   * /api/reports/app). Throws a ServerError to show.
   */
  async report(report: AppReport): Promise<void> {
    await this.call("POST", "/api/reports/app", { json: report });
  }

  /**
   * Checks text with LanguageTool (POST /api/grammar/v2/check), signed in. Gives the answer
   * as it came: the check waits or stops by its status.
   */
  checkGrammar = (
    fields: Record<string, string>,
  ): Promise<{ status: number; body: string }> =>
    this.send("POST", "/api/grammar/v2/check", { json: fields });

  /**
   * Tells the server the account took this app's first real step (POST /api/activation), at
   * most once a session; the server counts the first time only. Never throws: signed out, it
   * tries again next time.
   */
  async reportActivation(): Promise<void> {
    if (reportedActivation.has(this.app)) return;
    reportedActivation.add(this.app);
    try {
      await this.call("POST", "/api/activation", { json: { app: this.app } });
    } catch (error) {
      if (error instanceof ServerError && error.status === 401)
        reportedActivation.delete(this.app);
    }
  }

  /** Whether the app shows its "How is … going?" card now (GET /api/feedback/prompt). */
  async shouldAskRating(app: string): Promise<boolean> {
    const answer = await this.call<{ ask: boolean }>(
      "GET",
      `/api/feedback/prompt?app=${encodeURIComponent(app)}`,
    );
    return answer.ask === true;
  }

  /**
   * Looks a work up by its DOI, ISBN, arXiv or PubMed ID on the server,
   * which asks Crossref, DataCite, Open Library or PubMed. Null when
   * there is no such work; signed in only.
   */
  async lookUpWork(
    kind: LookupKind | "openalex",
    id: string,
  ): Promise<LookedUpWork | null> {
    const query = new URLSearchParams({ kind, id });
    try {
      const answer = await this.call<{ work: LookedUpWork }>(
        "GET",
        `/api/lookup/work?${query.toString()}`,
      );
      return answer.work;
    } catch (error) {
      if (!(error instanceof ServerError)) throw error;
      if (error.status === 404 && error.code === "not_found") return null;
      if (error.status === 401)
        throw new ServerError(
          401,
          error.code,
          t(
            "Sign in to your Scholarkit account to look up DOIs, ISBNs, arXiv and PubMed IDs.",
          ),
        );
      if (error.status === 429)
        throw new ServerError(
          429,
          error.code,
          t("Too many lookups at once. Wait a moment."),
        );
      if (error.status === 502)
        throw new ServerError(
          502,
          error.code,
          t("The lookup didn't get an answer. Try again later."),
        );
      throw error;
    }
  }

  /**
   * Papers whose title or authors match the words, from OpenAlex through
   * the server. With Pro, or an OpenAlex key kept with the account. The
   * error's code says why not: plus_needed, rate_limited, key_refused,
   * key_budget_used.
   */
  async searchPapers(q: string): Promise<PaperSearch> {
    return this.paperCall<PaperSearch>(
      `/api/lookup/search?${new URLSearchParams({ q }).toString()}`,
    );
  }

  /**
   * How papers may be searched for, before any search: titles and authors (Plus) or every
   * detail. Throws the notice a search would give: `plus_needed`, `search_off`, signed out.
   */
  paperSearchAccess(): Promise<{ access: "titles" | "details" }> {
    return this.paperCall("/api/lookup/search/access");
  }

  private async paperCall<T>(path: string): Promise<T> {
    try {
      return await this.call<T>("GET", path);
    } catch (error) {
      if (error instanceof ServerError && error.status === 401)
        throw new ServerError(
          401,
          error.code,
          t("Sign in to your Scholarkit account to search for papers."),
        );
      throw error;
    }
  }

  /** The binders the account can cite from: its own, then those shared with it. */
  async citableBinders(): Promise<CitableBinder[]> {
    return (await this.call<{ binders: CitableBinder[] }>("GET", "/api/binders"))
      .binders;
  }

  /** The works in the account's binders that match the words; in the binders named, or in all. */
  async searchBinderWorks(q: string, binders?: string[]): Promise<BinderWork[]> {
    const query = new URLSearchParams({ q });
    if (binders) query.set("binders", binders.join(","));
    return (
      await this.call<{ works: BinderWork[] }>(
        "GET",
        `/api/binders/works?${query.toString()}`,
      )
    ).works;
  }

  /** The cited works as their binders have them now. */
  async checkBinderWorks(
    works: { binder: string; item: string; path?: string; doi?: string }[],
  ): Promise<BinderCheck[]> {
    return (
      await this.call<{ works: BinderCheck[] }>("POST", "/api/binders/works/check", {
        json: { works },
      })
    ).works;
  }

  /**
   * What the cited sources say where citations stand, for the citation check
   * (`citationCheckRequest` and `citationCheckResponse` in @scholarkit/contracts).
   */
  checkCitations(request: unknown): Promise<unknown> {
    return this.call("POST", "/api/binders/citations/check", { json: request });
  }

  /** Whether the account keeps an OpenAlex key, and its last four characters. */
  openAlexKey(): Promise<{ saved: boolean; ending: string | null }> {
    return this.call("GET", "/api/account/openalex-key");
  }

  /** Keeps an OpenAlex key with the account, once OpenAlex takes it. */
  saveOpenAlexKey(key: string): Promise<{ saved: boolean; ending: string | null }> {
    return this.call("PUT", "/api/account/openalex-key", { json: { key } });
  }

  forgetOpenAlexKey(): Promise<{ saved: boolean; ending: string | null }> {
    return this.call("DELETE", "/api/account/openalex-key");
  }

  private memoryQuery(place: MemoryPlace, extra: Record<string, string> = {}): string {
    const query = new URLSearchParams({ ...extra, app: this.app });
    if (place.project) query.set("project", place.project);
    else if (place.folder) query.set("folder", place.folder);
    return query.toString();
  }

  /** Whether the assistant remembers here, and the switches it follows. */
  memorySettings(place: MemoryPlace): Promise<MemorySettings> {
    return this.call(
      "GET",
      `/api/assistant/memory/settings?${this.memoryQuery(place)}`,
    );
  }

  /** Changes this app's or this project's memory setting; answers the settings after it. */
  setMemory(
    place: MemoryPlace,
    set: "app" | "project",
    value: MemorySetting,
  ): Promise<MemorySettings> {
    return this.call("PUT", "/api/assistant/memory/settings", {
      json: { place: { app: this.app, ...place }, set, value },
    });
  }

  /** Clears what the assistant remembers about this project, this app or everything, for good. */
  async clearMemory(
    place: MemoryPlace,
    clear: "project" | "app" | "all",
  ): Promise<void> {
    await this.call(
      "DELETE",
      `/api/assistant/memory?${this.memoryQuery(clear === "project" ? place : {}, { clear })}`,
    );
  }

  /** The assistant's notes for a new conversation here. */
  memoryNotes(place: MemoryPlace): Promise<MemoryNotes> {
    return this.call("GET", `/api/assistant/memory/context?${this.memoryQuery(place)}`);
  }

  /** Keeps a note the assistant wrote, or replaces one. */
  async remember(
    place: MemoryPlace,
    level: "you" | "app" | "project",
    note: string,
    replaces?: string,
  ): Promise<void> {
    await this.call("POST", "/api/assistant/memory", {
      json: {
        place: { app: this.app, ...place },
        level,
        note,
        ...(replaces ? { replaces } : {}),
      },
    });
  }

  /** The signed-in account, or null when nobody is signed in. */
  async me(): Promise<Account | null> {
    try {
      return await this.call<Account>("GET", "/api/me");
    } catch (error) {
      if (error instanceof ServerError && error.status === 401) return null;
      throw error;
    }
  }

  /** What the account uses of its plan; null when nobody is signed in, or from a server without plans. */
  async usage(): Promise<Usage | null> {
    try {
      return await this.call<Usage>("GET", "/api/usage");
    } catch (error) {
      if (
        error instanceof ServerError &&
        (error.status === 401 || error.status === 404)
      )
        return null;
      throw error;
    }
  }

  /** Signs out the browser's session, on the Scholarkit server's own pages. */
  async signOut(): Promise<void> {
    await this.call("POST", "/api/auth/sign-out", { json: {} });
  }

  /** The account's projects of this app, newest first. */
  async projects(): Promise<ServerProject[]> {
    const list = await this.call<{ projects: ServerProject[] }>(
      "GET",
      `/api/projects?app=${this.app}`,
    );
    return list.projects;
  }

  project(id: string): Promise<ServerProject> {
    return this.call("GET", `/api/projects/${encodeURIComponent(id)}`);
  }

  /** A new project of this app: `linked` syncs with a folder, `online` lives on the server. */
  createProject(name: string, source: "linked" | "online"): Promise<ServerProject> {
    return this.call("POST", "/api/projects", {
      json: { name, source, app: this.app },
    });
  }

  renameProject(id: string, name: string): Promise<ServerProject> {
    return this.call("PATCH", `/api/projects/${encodeURIComponent(id)}`, {
      json: { name },
    });
  }

  deleteProject(id: string): Promise<void> {
    return this.call("DELETE", `/api/projects/${encodeURIComponent(id)}`);
  }

  /** Who is in the project, and for its owner the open invites. */
  people(id: string): Promise<People> {
    return this.call("GET", `/api/projects/${encodeURIComponent(id)}/members`);
  }

  /** Emails an invite (owner only). Inviting an address again sends a new link. */
  invite(id: string, email: string, role: ShareRole): Promise<Invite> {
    return this.call("POST", `/api/projects/${encodeURIComponent(id)}/invites`, {
      json: { email, role },
    });
  }

  cancelInvite(id: string, inviteId: string): Promise<void> {
    return this.call(
      "DELETE",
      `/api/projects/${encodeURIComponent(id)}/invites/${encodeURIComponent(inviteId)}`,
    );
  }

  /** Shares the project with a team the owner is in, or gives the team another role. */
  shareWithTeam(id: string, teamId: string, role: ShareRole): Promise<ProjectTeam> {
    return this.call("POST", `/api/projects/${encodeURIComponent(id)}/teams`, {
      json: { teamId, role },
    });
  }

  /** Stops sharing the project with a team. */
  unshareTeam(id: string, teamId: string): Promise<void> {
    return this.call(
      "DELETE",
      `/api/projects/${encodeURIComponent(id)}/teams/${encodeURIComponent(teamId)}`,
    );
  }

  /** Gives a member another role (owner only). */
  setRole(id: string, userId: string, role: ShareRole): Promise<Member> {
    return this.call("PATCH", memberPath(id, userId), { json: { role } });
  }

  /** The owner removes a member, or a member removes themselves: they leave. */
  removeMember(id: string, userId: string): Promise<void> {
    return this.call("DELETE", memberPath(id, userId));
  }

  /**
   * A ticket the desktop app's window opens the project's live connection with, for a minute,
   * and whether anyone else is in the project.
   */
  syncTicket(id: string): Promise<{ ticket: string; shared: boolean }> {
    return this.call("POST", `/api/projects/${encodeURIComponent(id)}/sync-ticket`);
  }

  /** What the server's document has that a copy with this state vector lacks. */
  async documentSync(
    id: string,
    stateVector: Uint8Array,
  ): Promise<{ update: Uint8Array; stateVector: Uint8Array }> {
    const answer = await this.call<{ update: string; stateVector: string }>(
      "POST",
      `/api/projects/${encodeURIComponent(id)}/document/sync`,
      { json: { stateVector: toBase64(stateVector) } },
    );
    return {
      update: fromBase64(answer.update),
      stateVector: fromBase64(answer.stateVector),
    };
  }

  documentUpdate(id: string, update: Uint8Array): Promise<void> {
    return this.call(
      "POST",
      `/api/projects/${encodeURIComponent(id)}/document/update`,
      {
        bytes: update,
      },
    );
  }

  /** The files whose bytes the server keeps for the project. */
  async assets(
    id: string,
  ): Promise<Array<{ hash: string; size: number; contentType: string }>> {
    const list = await this.call<{
      assets: Array<{ hash: string; size: number; contentType: string }>;
    }>("GET", `/api/projects/${encodeURIComponent(id)}/assets`);
    return list.assets;
  }

  /** Keeps a file's bytes for the project, by their SHA-256. */
  uploadAsset(
    id: string,
    hash: string,
    bytes: Uint8Array,
    type: string,
  ): Promise<void> {
    return this.call(
      "PUT",
      `/api/projects/${encodeURIComponent(id)}/assets/${encodeURIComponent(hash)}`,
      { bytes, type },
    );
  }

  /** Snapshots of the project, newest first: the server takes one each hour it changes. */
  async history(
    id: string,
  ): Promise<Array<{ id: string; kind: string; createdAt: string }>> {
    const list = await this.call<{
      snapshots: Array<{ id: string; kind: string; createdAt: string }>;
    }>("GET", `/api/projects/${encodeURIComponent(id)}/history`);
    return list.snapshots;
  }

  /** The project's pages as one snapshot holds them. */
  async snapshot(id: string, snapshotId: string): Promise<Record<string, string>> {
    const found = await this.call<{ files: Array<{ path: string; text: string }> }>(
      "GET",
      `/api/projects/${encodeURIComponent(id)}/history/${encodeURIComponent(snapshotId)}`,
    );
    return Object.fromEntries(found.files.map((file) => [file.path, file.text]));
  }

  /** Puts pages back as a snapshot holds them; the server keeps the project as it is first. */
  restore(id: string, snapshotId: string, paths: string[]): Promise<void> {
    return this.call(
      "POST",
      `/api/projects/${encodeURIComponent(id)}/history/${encodeURIComponent(snapshotId)}/restore`,
      { json: { paths } },
    );
  }
}

const memberPath = (id: string, userId: string) =>
  `/api/projects/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`;

/** Saves a file from the server's API on this computer, under `name`. */
export type SaveFile = (path: string, name: string) => Promise<void>;

/** In the browser the session cookie gets the file; the browser saves it as a download. */
export const browserSaveFile: SaveFile = async (path, name) => {
  const link = document.createElement("a");
  link.href = path;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
};

/**
 * Sends a message to Scholarkit support from a desktop app nobody is signed in to: straight from
 * the window, without the account's token, to `server` (the app's account server).
 */
export async function contactSupportSignedOut(
  server: string,
  message: object,
): Promise<void> {
  await new AccountServer(async (method, path, body) => {
    let response: Response;
    try {
      response = await fetch(`${server}${path}`, {
        method,
        credentials: "omit",
        headers: { "content-type": "application/json" },
        body: body && "json" in body ? JSON.stringify(body.json) : undefined,
      });
    } catch {
      throw new ServerError(
        0,
        "offline",
        t("The server can't be reached. Check your connection."),
      );
    }
    return { status: response.status, body: await response.text() };
  }, "cursive").contactSupport(message);
}
