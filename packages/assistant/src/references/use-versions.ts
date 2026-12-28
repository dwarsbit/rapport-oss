import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AskReferences, CheckedWork } from "./types";
import { useKept } from "./use-notices";
import {
  lookForVersions,
  proposalFor,
  toAsk,
  turnedDownKey,
  type Proposal,
} from "./versions";

export interface Versions {
  /** The DOI or the published version to propose for a work. */
  of: (work: CheckedWork) => Proposal | null;
  /** The works that lack something and weren't asked about yet. */
  open: CheckedWork[];
  /** Looks them up; absent when nobody is signed in. */
  look?: () => void;
  running: { done: number; total: number } | null;
  stop: () => void;
  /** Why the last run ended early, or how many works the sources didn't answer for. */
  problem: { message: string } | { failed: number } | null;
  /** The last run ended, and found nothing for any of its works. */
  nothing: boolean;
  /** Stops proposing this for the work. */
  turnDown: (work: CheckedWork, proposal: Proposal) => void;
}

/**
 * Missing DOIs and published versions of a project's works. Nothing is asked until the person
 * says so: the titles go to our server, and from there to Crossref and DataCite.
 */
export function useVersions(
  project: string,
  works: CheckedWork[],
  ask: AskReferences | null | undefined,
): Versions {
  const [kept, change] = useKept(project);
  const [running, setRunning] = useState<Versions["running"]>(null);
  const [problem, setProblem] = useState<Versions["problem"]>(null);
  const [nothing, setNothing] = useState(false);
  const run = useRef<AbortController | null>(null);
  useEffect(() => () => run.current?.abort(), [project]);

  // eslint-disable-next-line react-hooks/purity -- a month is counted from about now
  const open = useMemo(() => toAsk(works, kept, Date.now()), [works, kept]);

  const look = useCallback(() => {
    if (!ask || !open.length) return;
    run.current?.abort();
    const controller = new AbortController();
    run.current = controller;
    const total = open.length;
    let any = false;
    setProblem(null);
    setNothing(false);
    setRunning({ done: 0, total });
    void lookForVersions(
      open,
      ask,
      (found, done) => {
        const at = Date.now();
        any ||= Object.values(found).some(Boolean);
        change((now) => ({
          ...now,
          found: {
            ...now.found,
            ...Object.fromEntries(
              Object.entries(found).map(([key, work]) => [key, { at, work }]),
            ),
          },
        }));
        setRunning({ done, total });
      },
      controller.signal,
    )
      .then((failed) => {
        if (controller.signal.aborted) return;
        if (failed) setProblem({ failed });
        else setNothing(!any);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setProblem({
            message: error instanceof Error ? error.message : String(error),
          });
      })
      .finally(() => {
        if (run.current === controller) setRunning(null);
      });
  }, [ask, open, change]);

  const stop = useCallback(() => {
    run.current?.abort();
    setRunning(null);
  }, []);

  return useMemo(
    () => ({
      of: (work) => proposalFor(work, kept),
      open,
      look: ask ? look : undefined,
      running,
      stop,
      problem,
      nothing,
      turnDown: (work, proposal) =>
        change((now) => ({
          ...now,
          known: [...now.known, turnedDownKey(work, proposal)],
        })),
    }),
    [kept, open, ask, look, running, stop, problem, nothing, change],
  );
}
