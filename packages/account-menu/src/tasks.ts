import { useSyncExternalStore } from "react";
import { connectNotifications } from "./notifications";
import { onAccountChange } from "./signals";

/**
 * Work in the background, the same list in every app: what a model needs longer than about 10
 * seconds for. An app hands the work over with `startTask` and can close: the server does it
 * (apps/api/src/tasks.ts). With a key of one's own or a model on the computer the app does it
 * itself, and the task lasts as long as the app is open. TaskTray shows both.
 *
 * One list serves the whole page. `connectTasks` says how to reach the server.
 */

export type TaskKind =
  | "draft-talk"
  | "draft-poster"
  | "citations"
  | "fill"
  | "quick-check"
  | "practice"
  | "exam"
  | "questions"
  | "cards"
  | "syllabus"
  | "plan"
  | "transcription";

export type TaskApp =
  "polemic" | "cursive" | "binder" | "waypoint" | "primer" | "rapport";

/** Where a result opens (`taskPlace` in the contracts). */
export interface TaskPlace {
  /** The project in the account. */
  project?: string;
  /** A project that is only on this computer. */
  device?: string;
  /** What the app opens inside it: a page, a file or a deck. */
  path?: string;
}

export interface TaskProblem {
  code: string;
  message: string;
}

/** `taskInfo` in the contracts. */
export interface TaskInfo {
  id: string;
  app: TaskApp;
  kind: TaskKind;
  name: string;
  place: TaskPlace;
  state: "queued" | "running" | "done" | "stopped" | "failed";
  done: number;
  total: number;
  problem: TaskProblem | null;
  startedAt: string;
  endedAt: string | null;
  later: boolean;
  /** Done by this app itself: it stops when the app closes. */
  local?: true;
}

/** One question to the model, as an app's own `send` takes it. */
export interface TaskTurn {
  messages: object[];
  tools?: object[];
  size?: "small";
  /** The answer must have a JSON object in it: asked once more when it has none. */
  json?: boolean;
}

export interface TaskReply {
  role: "assistant";
  content: string;
  tool_calls?: {
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }[];
}

export type TaskAnswer =
  { reply: TaskReply } | { body: unknown } | { problem: TaskProblem };

/** `taskResult` in the contracts: the answers in the order asked, null for one not in yet. */
export interface TaskResult extends TaskInfo {
  data: Record<string, unknown>;
  answers: (TaskAnswer | null)[];
}

/** `taskRequest` in the contracts. */
export interface TaskRequest {
  app: TaskApp;
  kind: TaskKind;
  name: string;
  place?: TaskPlace;
  data?: Record<string, unknown>;
  work:
    | { kind: "turns"; turns: TaskTurn[] }
    | { kind: "route"; route: string; body: Record<string, unknown> };
}

/** Asks a model of the person's own. Its error is written for the person. */
export type AskTurn = (turn: TaskTurn, signal: AbortSignal) => Promise<TaskReply>;

export interface TaskServer {
  /** Asks the API; rejects with what went wrong. */
  call(
    method: "GET" | "POST" | "DELETE",
    path: string,
    json?: object,
  ): Promise<unknown>;
  /** A page on our hosts hears of changes by signal; an app of its own asks now and then. */
  live: boolean;
  /**
   * The language of the words the server writes, as a notification's. Left out, the app's
   * active language; a page that translates per request (the account's) names its own.
   */
  language?: string;
}

/** How often an app without signals asks, while something runs and while nothing does. */
const BUSY_MS = 5_000;
const IDLE_MS = 60_000;
/** Questions of one task, and tasks of one app, that are out at a time on one's own model. */
const TURNS_AT_ONCE = 3;
const LOCAL_AT_ONCE = 3;

interface LocalTask {
  info: TaskInfo;
  data: Record<string, unknown>;
  turns: TaskTurn[];
  answers: (TaskAnswer | null)[];
  ask: AskTurn;
  controller: AbortController | null;
}

let server: TaskServer | null = null;
let listed: TaskInfo[] = [];
const local = new Map<string, LocalTask>();
let shown: readonly TaskInfo[] = [];
const listeners = new Set<() => void>();
/** Tasks a page shows itself, by how many places show them. */
const held = new Map<string, number>();
let loading: Promise<void> | null = null;
let again = false;
let last = 0;

export const isRunning = (task: Pick<TaskInfo, "state">) =>
  task.state === "running" || task.state === "queued";

/** Whether both are the same project, in the account or on this computer. */
export const samePlace = (a: TaskPlace, b: TaskPlace): boolean =>
  a.project !== undefined
    ? a.project === b.project
    : a.device !== undefined && a.device === b.device;

/** What ended first, the latest on top; what runs under it, in the order it was started. */
const inOrder = (a: TaskInfo, b: TaskInfo) =>
  Number(isRunning(a)) - Number(isRunning(b)) ||
  (isRunning(a)
    ? a.startedAt.localeCompare(b.startedAt)
    : (b.endedAt ?? "").localeCompare(a.endedAt ?? ""));

function publish() {
  shown = [...[...local.values()].map(({ info }) => info), ...listed].sort(inOrder);
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const currentTasks = () => shown;
const NONE: readonly TaskInfo[] = [];

/** The account's tasks, and this app's own. */
export const useTaskList = (): readonly TaskInfo[] =>
  useSyncExternalStore(subscribe, currentTasks, () => NONE);

/** Reads the list again; calls while it is being read are one more read after it. */
export function refreshTasks(): Promise<void> {
  if (loading) {
    again = true;
    return loading;
  }
  if (!server) return Promise.resolve();
  loading = (async () => {
    do {
      again = false;
      // Another one than at the start, when the app connected again meanwhile.
      const from: TaskServer | null = server;
      if (!from) return;
      try {
        const { tasks } = (await from.call("GET", "/api/tasks")) as {
          tasks: TaskInfo[];
        };
        // Another account, or none, by the time the answer is in.
        if (server === from) {
          listed = tasks;
          publish();
        }
      } catch {
        // Offline, signed out, or a server from before tasks: the list stays as it is.
      }
    } while (again);
  })().finally(() => (loading = null));
  return loading;
}

/** Follows the account's tasks on this server. Returns how to stop. */
export function connectTasks(to: TaskServer): () => void {
  server = to;
  void refreshTasks();
  // The account's notifications come over the same connection (notifications.ts).
  const stops: (() => void)[] = [connectNotifications(to)];
  if (to.live) stops.push(onAccountChange(["tasks"], refreshTasks));
  else {
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      timer = setTimeout(
        () => void refreshTasks().then(next),
        listed.some(isRunning) ? BUSY_MS : IDLE_MS,
      );
    };
    const back = () => {
      if (document.visibilityState !== "hidden") void refreshTasks();
      next();
    };
    // A task that starts or ends changes how soon to ask again.
    let busy = false;
    stops.push(
      subscribe(() => {
        if (busy === listed.some(isRunning)) return;
        busy = !busy;
        next();
      }),
    );
    document.addEventListener("visibilitychange", back);
    next();
    stops.push(() => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    });
  }
  return () => {
    for (const stop of stops) stop();
    if (server !== to) return;
    server = null;
    listed = [];
    publish();
  };
}

const at = (id: string, rest = "") => `/api/tasks/${encodeURIComponent(id)}${rest}`;

function reach(): TaskServer {
  if (!server) throw new Error("No server to work in the background");
  return server;
}

/**
 * Starts work in the background, on our model or, with `ask`, on one of the person's own. Rejects
 * when it can't start, as on Free or without credits.
 */
export async function startTask(
  request: TaskRequest,
  ask?: AskTurn,
): Promise<TaskInfo> {
  if (ask) return startLocal(request, ask);
  const info = (await reach().call("POST", "/api/tasks", request)) as TaskInfo;
  if (!listed.some(({ id }) => id === info.id)) {
    listed = [...listed, info];
    publish();
  }
  return info;
}

/** A task with its answers so far. Rejects when it is gone. */
export async function taskResult(id: string): Promise<TaskResult> {
  const own = local.get(id);
  if (own) return { ...own.info, data: own.data, answers: [...own.answers] };
  return (await reach().call("GET", at(id))) as TaskResult;
}

function change(id: string, next: (task: TaskInfo) => TaskInfo | null) {
  listed = listed.flatMap((task) => (task.id === id ? (next(task) ?? []) : task));
  publish();
}

/** Stops a task; the answers that are in stay. */
export async function stopTask(id: string): Promise<void> {
  const own = local.get(id);
  if (own) {
    own.controller?.abort();
    own.controller = null;
    if (own.info.done === 0) local.delete(id);
    else set(own, { state: "stopped", endedAt: new Date().toISOString(), later: true });
    publish();
    fillUp();
    return;
  }
  change(id, (task) =>
    task.done === 0 ? null : { ...task, state: "stopped", later: true },
  );
  await reach().call("POST", at(id, "/stop"));
}

/** Goes on with a task that failed. */
export async function tryTaskAgain(id: string): Promise<void> {
  const own = local.get(id);
  if (own) {
    set(own, { state: "queued", problem: null, endedAt: null, later: false });
    fillUp();
    return;
  }
  await reach().call("POST", at(id, "/again"));
  await refreshTasks();
}

/** The person handled the result, or doesn't want it: it goes. */
export async function dismissTask(id: string): Promise<void> {
  const own = local.get(id);
  if (own) {
    own.controller?.abort();
    local.delete(id);
    publish();
    fillUp();
    return;
  }
  change(id, () => null);
  await server?.call("DELETE", at(id)).catch(() => {
    // Offline: the server forgets it in a few days.
  });
}

/** The person saw that these ended, and handles them later. */
export async function putOff(ids: readonly string[]): Promise<void> {
  const from = server;
  await Promise.all(
    ids.map((id) => {
      const own = local.get(id);
      if (own) return set(own, { later: true });
      change(id, (task) => ({ ...task, later: true }));
      return from?.call("POST", at(id, "/later")).catch(() => {});
    }),
  );
}

/** This page shows the task itself, so no card says that it is ready. Returns how to stop. */
export function holdTask(id: string): () => void {
  held.set(id, (held.get(id) ?? 0) + 1);
  publishSoon();
  return () => {
    const left = (held.get(id) ?? 1) - 1;
    if (left > 0) held.set(id, left);
    else held.delete(id);
    publishSoon();
  };
}
/** Held and let go while React renders: the list says so right after. */
const publishSoon = () => queueMicrotask(publish);
export const isHeld = (id: string) => held.has(id);

// The person's own model: this app asks it.

function set(task: LocalTask, next: Partial<TaskInfo>) {
  task.info = { ...task.info, ...next };
  publish();
}

function startLocal(request: TaskRequest, ask: AskTurn): TaskInfo {
  if (request.work.kind !== "turns") throw new Error("Only our server does this");
  const { turns } = request.work;
  const task: LocalTask = {
    info: {
      id: `local-${++last}`,
      app: request.app,
      kind: request.kind,
      name: request.name,
      place: request.place ?? {},
      state: "queued",
      done: 0,
      total: turns.length,
      problem: null,
      startedAt: new Date().toISOString(),
      endedAt: null,
      later: false,
      local: true,
    },
    data: request.data ?? {},
    turns,
    answers: turns.map(() => null),
    ask,
    controller: null,
  };
  local.set(task.info.id, task);
  publish();
  fillUp();
  return task.info;
}

/** Starts what waits, as far as there is room. */
function fillUp() {
  for (const task of local.values()) {
    const busy = [...local.values()].filter(({ controller }) => controller).length;
    if (busy >= LOCAL_AT_ONCE) return;
    if (task.info.state === "queued") void runLocal(task);
  }
}

async function runLocal(task: LocalTask) {
  const controller = new AbortController();
  const { signal } = controller;
  task.controller = controller;
  set(task, { state: "running" });
  let problem: TaskProblem | null = null;
  const todo = task.turns.flatMap((turn, n) => (task.answers[n] ? [] : [{ turn, n }]));
  const worker = async () => {
    for (let next = todo.shift(); next && !problem; next = todo.shift()) {
      try {
        let reply = await task.ask(next.turn, signal);
        if (next.turn.json && !signal.aborted && !hasObject(reply.content))
          reply = await task.ask(next.turn, signal);
        if (signal.aborted) return;
        task.answers[next.n] = { reply };
        set(task, { done: task.info.done + 1 });
      } catch (error) {
        // What stops one question of the person's own model stops them all.
        problem ??= {
          code: "own_model",
          message: error instanceof Error ? error.message : String(error),
        };
      }
    }
  };
  await Promise.all(Array.from({ length: TURNS_AT_ONCE }, worker));
  if (signal.aborted) return;
  task.controller = null;
  set(task, {
    state: problem ? "failed" : "done",
    problem,
    endedAt: new Date().toISOString(),
  });
  fillUp();
}

/** Whether a text has a JSON object in it, in a code fence or between words. */
function hasObject(text: string): boolean {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to < from) return false;
  try {
    JSON.parse(text.slice(from, to + 1));
    return true;
  } catch {
    return false;
  }
}

/** For tests: no server, no tasks. */
export function forgetTasks() {
  for (const { controller } of local.values()) controller?.abort();
  local.clear();
  held.clear();
  listed = [];
  server = null;
  publish();
}
