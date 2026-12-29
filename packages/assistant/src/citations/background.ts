/**
 * A check that goes on when its panel closes. The app has the server look up
 * the sources and check the quotes, which takes seconds; the paraphrases then
 * go to the model as one task in the background, which the server finishes
 * also when the app closes. The panel, once it is open, reads the verdicts
 * into what is kept on this device, and the task is over.
 */

import {
  dismissTask,
  holdTask,
  isRunning,
  samePlace,
  stopTask,
  taskProblem,
  taskResult,
  useTaskList,
  type TaskApp,
  type TaskInfo,
  type TaskPlace,
} from "@scholarkit/account-menu";
import { t } from "@scholarkit/i18n";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { answerText, startWork } from "../background";
import type { SendTurn } from "../types";
import { runCheck, type RunOptions, type Waiting } from "./run";
import { keepResults, readKept, writeKept } from "./store";
import type { CheckedSource, CitationResult, Cited, Passage } from "./types";
import { readVerdict, verdictMessages } from "./verdict";

/** Where the tray lists the check, and where it opens again. */
export interface CheckPlace {
  app: TaskApp;
  /** The project, and the page or file when only that is checked. */
  place: TaskPlace;
  /** What is checked: the page's or the project's name. */
  name: string;
}

/** What a task keeps next to its questions: enough to make each verdict a result. */
interface Kept {
  /** How many citations were done before the model's part. */
  before: number;
  waiting: {
    id: string;
    source: CheckedSource;
    passages: Passage[];
    elsewhere?: CitationResult["elsewhere"];
  }[];
}

interface Run {
  /** Looking up sources and checking quotes; null once that is over. */
  progress: { done: number; total: number } | null;
  controller: AbortController | null;
  problem: string | null;
}

const runs = new Map<string, Run>();
/** `before` of the tasks whose data was read. */
const before = new Map<string, number>();
const listeners = new Set<() => void>();
const setRun = (project: string, run: Run) => {
  runs.set(project, run);
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export interface StartCheck {
  /** Names the project on this device. */
  project: string;
  cited: Cited[];
  check: RunOptions["check"];
  meaning: boolean;
  where: CheckPlace;
  /** Who judges the paraphrases; without it only quotes are checked. */
  model?: { kind: NonNullable<RunOptions["model"]>; own: SendTurn | null };
}

/** Starts a check: its citations' old results go first. */
export async function startCheck(options: StartCheck): Promise<void> {
  const { project, cited, model, where } = options;
  runs.get(project)?.controller?.abort();
  const controller = new AbortController();
  const { signal } = controller;
  const say = (progress: Run["progress"], problem: string | null = null) => {
    if (!signal.aborted)
      setRun(project, { progress, problem, controller: progress && controller });
  };
  say({ done: 0, total: cited.length });
  const ids = new Set(cited.map(({ id }) => id));
  const kept = readKept(project);
  writeKept(project, {
    at: Date.now(),
    results: Object.fromEntries(
      Object.entries(kept.results).filter(([id]) => !ids.has(id)),
    ),
    fine: kept.fine,
  });
  const waiting: Waiting[] = [];
  let done = 0;
  try {
    await runCheck({
      cited,
      check: options.check,
      ...(model && {
        model: model.kind,
        onWaiting: (one: Waiting) => waiting.push(one),
      }),
      meaning: Boolean(model) && options.meaning,
      signal,
      onResult: (result) => keepResults(project, [result]),
      onProgress: (now, total) => say({ done: (done = now), total }),
    });
    if (signal.aborted) return;
    if (waiting.length) {
      const task = await startWork(
        {
          app: where.app,
          kind: "citations",
          name: where.name,
          place: where.place,
          data: {
            before: done,
            waiting: waiting.map(({ cited: { id }, ...found }) => ({ id, ...found })),
          } satisfies Kept,
          work: {
            kind: "turns",
            turns: waiting.map(({ cited: entry, passages, source }) => ({
              messages: verdictMessages(entry, passages, source.unit),
              json: true,
            })),
          },
        },
        model?.own ?? null,
      );
      before.set(task.id, done);
      // Stopped while it was being handed over.
      if (signal.aborted) return void dismissTask(task.id);
    }
    say(null);
  } catch (error) {
    say(
      null,
      error instanceof Error && error.message ? error.message : t("Try again."),
    );
  }
}

/** A task's answers as results: those that are in. */
function resultsOf(kept: Kept, answers: Parameters<typeof answerText>[0][]) {
  return kept.waiting.flatMap(({ id, source, passages, elsewhere }, at) => {
    const answer = answers[at];
    if (!answer) return [];
    const shared = {
      id,
      kind: "paraphrase" as const,
      source,
      quotes: [],
      passages,
      ...(elsewhere ? { elsewhere } : {}),
    };
    const text = answerText(answer);
    const verdict = text === null ? null : readVerdict(text, passages);
    const result: CitationResult = verdict
      ? { ...shared, ...verdict }
      : {
          ...shared,
          verdict: "cant",
          cant: "failed",
          reason:
            "problem" in answer
              ? taskProblem(answer)
              : t("The model's answer couldn't be read. Try again."),
        };
    return [result];
  });
}

/** Reads what is in of a task; one that ended is over with that. */
async function readTask(project: string, task: TaskInfo): Promise<void> {
  const { data, answers } = await taskResult(task.id);
  const kept = data as unknown as Kept;
  before.set(task.id, kept.before);
  keepResults(project, resultsOf(kept, answers));
  if (isRunning(task)) {
    for (const listener of listeners) listener();
    return;
  }
  before.delete(task.id);
  setRun(project, {
    progress: null,
    controller: null,
    problem: task.state === "failed" ? taskProblem(task) : null,
  });
  await dismissTask(task.id);
}

/** The check of a project, for its panel: how far it is, and what is in goes to the results. */
export function useCheck(
  project: string,
  { app, place }: CheckPlace,
  /** A task on our model ended: the month's use changed. */
  onUsed?: () => void,
) {
  const run = useSyncExternalStore(
    subscribe,
    () => runs.get(project),
    () => undefined,
  );
  const tasks = useTaskList();
  const mine = useMemo(
    () =>
      tasks.filter(
        (task) =>
          task.kind === "citations" && task.app === app && samePlace(task.place, place),
      ),
    [tasks, app, place],
  );
  const used = useRef(onUsed);
  useEffect(() => {
    used.current = onUsed;
  });
  const ids = mine.map(({ id }) => id).join(" ");
  // The panel shows them itself: no card says that they are ready.
  useEffect(() => {
    const stops = ids ? ids.split(" ").map(holdTask) : [];
    return () => stops.forEach((stop) => stop());
  }, [ids]);
  const state = mine.map(({ id, done, state }) => `${id} ${done} ${state}`).join("\n");
  const latest = useRef(mine);
  useEffect(() => {
    latest.current = mine;
  });
  useEffect(() => {
    if (!state) return;
    for (const task of latest.current)
      void readTask(project, task).then(
        () => {
          if (!isRunning(task) && !task.local) used.current?.();
        },
        () => {
          // Offline, or gone: read again when the task changes or the panel opens again.
        },
      );
  }, [project, state]);

  const task = mine.find(isRunning);
  const start = task ? (before.get(task.id) ?? 0) : 0;
  const progress = run?.progress
    ? run.progress
    : task
      ? { done: start + task.done, total: start + task.total }
      : null;
  return {
    progress,
    problem: progress ? null : (run?.problem ?? null),
    stop: () => {
      if (run?.controller) {
        run.controller.abort();
        setRun(project, { progress: null, controller: null, problem: null });
      } else if (task) void stopTask(task.id).catch(() => {});
    },
  };
}
