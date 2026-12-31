/**
 * Where each part of Scholarkit lives on the web. Every part has its own host under one domain:
 * the dashboard and Courses at app.<domain>, sign-in and the account at account.<domain>, the API at
 * api.<domain>, the MCP server at mcp.<domain>, and each app at <app>.<domain>, with its projects
 * at /projects/<id>. A page finds the others from its own address, so the same build serves
 * production, staging and a computer of one's own (http://binder.scholarkit.localhost:8080).
 * No imports, so the desktop apps, the website and the API can read it too.
 */

/** The parts with a host of their own. */
export const WEB_HOSTS = [
  "app",
  "account",
  "api",
  "mcp",
  "polemic",
  "cursive",
  "binder",
  "waypoint",
  "rapport",
  "primer",
  "automata",
  "figure",
  "logic",
  "formula",
  "chart",
  "molecule",
] as const;

export type WebHost = (typeof WEB_HOSTS)[number];

/** The apps among them, each serving its projects at /projects/<id>. */
export type WebApp =
  "polemic" | "cursive" | "binder" | "waypoint" | "rapport" | "primer";

const isWebHost = (label: string): label is WebHost =>
  (WEB_HOSTS as readonly string[]).includes(label);

/**
 * The domain an address is on, with its scheme and port: for https://binder.scholarkit.app,
 * { protocol: "https:", domain: "scholarkit.app", port: "" }. Null when the address is not on one
 * of our hosts (a development server on localhost, the desktop app's own window): there each
 * address below stays on the page's own origin.
 */
export function webDomain(
  from: string | URL,
): { protocol: string; domain: string; port: string } | null {
  let url: URL;
  try {
    url = new URL(from);
  } catch {
    return null;
  }
  const [first, ...rest] = url.hostname.split(".");
  if (!first || rest.length === 0 || !isWebHost(first)) return null;
  return { protocol: url.protocol, domain: rest.join("."), port: url.port };
}

/** The origin of a part of Scholarkit, seen from `from`; null when `from` is not on our hosts. */
export function webOrigin(host: WebHost, from: string | URL): string | null {
  const found = webDomain(from);
  if (!found) return null;
  return `${found.protocol}//${host}.${found.domain}${found.port ? `:${found.port}` : ""}`;
}

/**
 * The address of `path` on a part of Scholarkit, seen from `from` (the page's own address by
 * default). Off our hosts it is the path itself, on the page's own origin.
 */
export function webAddress(host: WebHost, path = "/", from?: string | URL): string {
  const here = from ?? (typeof location === "undefined" ? undefined : location.href);
  const origin = here === undefined ? null : webOrigin(host, here);
  return origin ? `${origin}${path}` : path;
}

/** A page of the account (sign-in, the account page, the plan card): account.<domain>. */
export const accountPage = (path: string, from?: string | URL): string =>
  webAddress("account", path, from);

/** The dashboard with every project: app.<domain>/. */
export const dashboardPage = (from?: string | URL): string =>
  webAddress("app", "/", from);

/** A project in its app, or the app's list of projects without an id. */
export const projectPage = (app: WebApp, id?: string, from?: string | URL): string =>
  webAddress(app, id ? `/projects/${encodeURIComponent(id)}` : "/projects", from);

/** A course's page in Courses, or its list of students; all courses without one. For pageAddress. */
export const coursePath = (course?: string, part?: "students"): string =>
  course
    ? `/courses/${encodeURIComponent(course)}${part ? `/${part}` : ""}`
    : "/courses";

const APP_NAMES: readonly string[] = [
  "polemic",
  "cursive",
  "binder",
  "waypoint",
  "rapport",
  "primer",
  "automata",
  "figure",
  "logic",
  "formula",
  "chart",
  "molecule",
];

/**
 * The address of a page named by its place in Scholarkit: /binder/projects/<id> is Binder's (on
 * binder.<domain>, at /projects/<id>), / is the dashboard (app.<domain>) with Courses beside it at
 * /courses, and any other path a page of the account (account.<domain>). `from` is the page's own address, or a desktop app's
 * server. Off our hosts: on a development server the path itself; from a server of another
 * kind (one of someone's own), the path on that server.
 */
export function pageAddress(page: string, from?: string | URL): string {
  // Already an address.
  if (/^[a-z][a-z0-9+.-]*:/i.test(page)) return page;
  const cut = page.search(/[?#]/);
  const path = cut < 0 ? page : page.slice(0, cut);
  const tail = cut < 0 ? "" : page.slice(cut);
  const first = path.split("/")[1] ?? "";
  let host: WebHost;
  let inside: string;
  if (APP_NAMES.includes(first)) {
    host = first as WebHost;
    inside = path.slice(first.length + 1) || "/";
  } else if (path === "/" || path === "" || first === "courses") {
    host = "app";
    inside = path || "/";
  } else {
    host = "account";
    inside = path;
  }
  if (from === undefined) {
    const origin =
      typeof location === "undefined" ? null : webOrigin(host, location.href);
    return origin ? `${origin}${inside}${tail}` : page;
  }
  const origin = webOrigin(host, from);
  return origin
    ? `${origin}${inside}${tail}`
    : `${String(from).replace(/\/+$/, "")}${page}`;
}

/**
 * An account page as the phone apps open it, marked with ?from=phone: Apple lets an app sell only
 * through the App Store, so a page the app links to doesn't sell plans and credits (App Review
 * Guidelines, 3.1.1). Every other page stays as it is.
 */
export function fromPhone(page: string): string {
  const [, path = "", query, hash = ""] = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(page) ?? [];
  if (path !== "/account") return page;
  return `${path}${query ? `${query}&` : "?"}from=phone${hash}`;
}

/** Whether a phone app opened this page: its address has the mark `fromPhone` gives it. */
export const isFromPhone = (params: Record<string, string | string[] | undefined>) =>
  params.from === "phone";

/** Sign-in, coming back to `back` (an address on one of our hosts) afterwards. */
export const signInPage = (back?: string, from?: string | URL): string =>
  accountPage(back ? `/sign-in?next=${encodeURIComponent(back)}` : "/sign-in", from);

/**
 * The account's page for a project that won't open, because it was deleted or isn't shared with
 * the account signed in: account.<domain>/unavailable?app=…&id=…. It offers to switch accounts
 * and come back to the project.
 */
export const unavailablePage = (
  app: "polemic" | "cursive" | "binder" | "waypoint",
  id: string,
  from?: string | URL,
): string => accountPage(`/unavailable?app=${app}&id=${encodeURIComponent(id)}`, from);
