import { ON_PHONES } from "./phones";
// Only the type: the names of hidden features stay out of the apps.
import type { FeatureId } from "./registry";

/** The last answer, for a start without the server. */
const KEY = "scholarkit-features";
/** How long an app waits for the answer before it starts with the last one. */
const WAIT_MS = 1_000;

let shown: ReadonlySet<string> | null = null;

/** The features in an answer. A newer or older server may name some we don't know. */
const idsIn = (ids: unknown): string[] | null =>
  Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : null;

function lastAnswer(): string[] | null {
  try {
    return idsIn(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return null;
  }
}

function keep(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    // Without storage the next start asks again.
  }
}

/** The web apps ask their own address. */
async function fromPage(): Promise<unknown> {
  const answer = await fetch("/api/features", {
    headers: { accept: "application/json" },
  });
  if (!answer.ok) throw new Error(`The server answered ${answer.status}`);
  return answer.json();
}

/** Settings → Updates of the desktop apps: `AUTO_KEY` of @scholarkit/updates. */
const UPDATES_KEY = "scholarkit.updates.auto";

/**
 * How a desktop app asks: through its Rust side, which adds the account's token if there is one.
 * It doesn't ask when the reader turned the check for updates off, so an app without an account
 * can stay quiet. New features then come with a new version, once their flag is gone.
 */
export const askThrough =
  (request: () => Promise<{ status: number; body: unknown }>) =>
  async (): Promise<unknown> => {
    if (localStorage.getItem(UPDATES_KEY) === "false") throw new Error("Not asked");
    const { status, body } = await request();
    if (status !== 200) throw new Error(`The server answered ${status}`);
    return typeof body === "string" ? JSON.parse(body) : body;
  };

export interface StartFeatures {
  /** Asks `GET /api/features` and gives the body. The desktop apps give `askThrough`. */
  ask?: () => Promise<unknown>;
  /** The phone app: it has what its build has, whatever the server says (`ON_PHONES`). */
  phone?: boolean;
  /** A development build: without an answer it shows everything. */
  dev?: boolean;
  wait?: number;
}

/**
 * Finds out which features to show, once, before an app loads its screens: `isShown` stays the
 * same until the app starts again, so modules may read it as they load. Without an answer in time
 * it goes by the last one, and a late answer counts from the next start. It never fails.
 */
export async function startFeatures({
  ask = fromPage,
  phone = false,
  dev = false,
  wait = WAIT_MS,
}: StartFeatures = {}): Promise<void> {
  if (phone && !dev) {
    shown = new Set(ON_PHONES);
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const answered = (async () => {
    const ids = idsIn(((await ask()) as { shown?: unknown } | null)?.shown);
    if (ids) keep(ids);
    return ids;
  })().catch(() => null);
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), wait);
  });
  const answer = await Promise.race([answered, late]);
  clearTimeout(timer);
  const ids = answer ?? (dev ? null : (lastAnswer() ?? []));
  shown = ids && new Set(ids);
}

/**
 * Whether to show a feature. Before `startFeatures`, everything shows in tests and development
 * and nothing in a built app.
 */
export const isShown = (id: FeatureId): boolean =>
  shown ? shown.has(id) : Boolean(import.meta.env?.DEV);
