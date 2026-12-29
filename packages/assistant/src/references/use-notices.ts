import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { findNotices, knownKey, noticeKeys, noticeOf, type WorkIds } from "./notices";
import { readKeptReferences, writeKeptReferences, type KeptReferences } from "./store";
import type { AskNotices, PaperNotice } from "./types";

const HOUR_MS = 60 * 60 * 1000;
/** The server renews its list every night, so more often finds nothing new. */
const ASK_AGAIN_AFTER_MS = 6 * HOUR_MS;
/** Adding ten sources asks once. */
const SETTLE_MS = 1500;

// One copy per project for the whole app: the lists, the open item, the check's page and the
// marks in a text all show the same.
const kept = new Map<string, KeptReferences>();
const listeners = new Set<() => void>();

function keptOf(project: string): KeptReferences {
  let value = kept.get(project);
  if (!value) {
    value = readKeptReferences(project);
    kept.set(project, value);
  }
  return value;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** What is kept for a project, and how to change it. */
export function useKept(project: string) {
  const value = useSyncExternalStore(subscribe, () => keptOf(project));
  const change = useCallback(
    (next: (now: KeptReferences) => KeptReferences) => {
      const changed = next(keptOf(project));
      kept.set(project, changed);
      writeKeptReferences(project, changed);
      for (const listener of listeners) listener();
    },
    [project],
  );
  return [value, change] as const;
}

/** Forgets what is in memory, as when the app starts. For tests. */
export function forgetKept() {
  kept.clear();
  offered = new Map();
}

// What was asked about works that aren't in a project, such as those a menu offers to cite.
// Null when there is no notice; gone when the app closes.
let offered: ReadonlyMap<string, PaperNotice | null> = new Map();

export interface WorkNotice {
  notice: PaperNotice;
  /** The person said they know: it isn't marked any more, and still told on the check's page. */
  known: boolean;
}

export interface Notices {
  /** The notice that counts for a work, if any. */
  of: (work: WorkIds) => WorkNotice | null;
  /** The notice to mark a work with: null when the person knows about it. */
  marked: (work: WorkIds) => PaperNotice | null;
  /** Stops marking the paper for this notice, or marks it again. */
  setKnown: (notice: PaperNotice, known: boolean) => void;
  /** When the server last answered, in milliseconds; 0 when it never did. */
  at: number;
  /** Asks the server again now. Rejects with why it didn't answer. */
  renew: () => Promise<void>;
  /** Asks about works that aren't in the project yet, such as those a menu offers. */
  look: (works: WorkIds[]) => void;
}

/**
 * Keeps the notices of a project's works: asks when the project opens, when
 * a work is added and a few times a day. Without `ask`, as when nobody is
 * signed in, what was found before still shows.
 */
export function useNotices(
  project: string,
  works: WorkIds[],
  ask: AskNotices | null | undefined,
  /** Called with the notices an answer has that the one before it lacked. */
  onNew?: (notices: PaperNotice[]) => void,
): Notices {
  const [value, change] = useKept(project);
  const keys = [...new Set(works.flatMap(noticeKeys))].sort().join("\n");
  const tell = useRef(onNew);
  useEffect(() => {
    tell.current = onNew;
  });

  const renew = useCallback(async () => {
    if (!ask) return;
    const asked = keys ? keys.split("\n") : [];
    const notices = asked.length ? await findNotices(asked, ask) : [];
    const before = new Set(keptOf(project).notices.map(knownKey));
    change((now) => ({ ...now, asked, notices, noticesAt: Date.now() }));
    const fresh = notices.filter((notice) => !before.has(knownKey(notice)));
    if (fresh.length) tell.current?.(fresh);
  }, [ask, keys, change, project]);

  useEffect(() => {
    if (!ask || !keys) return;
    const now = keptOf(project);
    const asked = new Set(now.asked);
    const isNew = keys.split("\n").some((key) => !asked.has(key));
    const wait = isNew
      ? SETTLE_MS
      : Math.max(SETTLE_MS, now.noticesAt + ASK_AGAIN_AFTER_MS - Date.now());
    // Offline or signed out just now: the next change or the next start asks again.
    const timer = setTimeout(() => void renew().catch(() => {}), wait);
    return () => clearTimeout(timer);
  }, [ask, keys, project, renew, value.noticesAt]);

  const look = useCallback(
    (others: WorkIds[]) => {
      if (!ask) return;
      const asked = new Set(keptOf(project).asked);
      const open = [...new Set(others.flatMap(noticeKeys))].filter(
        (key) => !asked.has(key) && !offered.has(key),
      );
      if (!open.length) return;
      const answer = (notices: PaperNotice[]) => {
        const found = new Map(notices.map((notice) => [notice.key, notice]));
        offered = new Map([
          ...offered,
          ...open.map((key) => [key, found.get(key) ?? null] as const),
        ]);
        for (const listener of listeners) listener();
      };
      // Asked once, also when typing goes on before the answer is there.
      answer([]);
      void findNotices(open, ask)
        .then(answer)
        .catch(() => {
          offered = new Map([...offered].filter(([key]) => !open.includes(key)));
        });
    },
    [ask, project],
  );
  const others = useSyncExternalStore(subscribe, () => offered);

  return useMemo(() => {
    const byKey = new Map(
      [...others.values()]
        .filter((notice) => notice !== null)
        .concat(value.notices)
        .map((notice) => [notice.key, notice]),
    );
    const known = new Set(value.known);
    const of: Notices["of"] = (work) => {
      const notice = noticeOf(work, byKey);
      return notice && { notice, known: known.has(knownKey(notice)) };
    };
    return {
      of,
      marked: (work) => {
        const found = of(work);
        return found && !found.known ? found.notice : null;
      },
      setKnown: (notice, isKnown) =>
        change((now) => {
          const others = now.known.filter((key) => key !== knownKey(notice));
          return {
            ...now,
            known: isKnown ? [...others, knownKey(notice)] : others,
          };
        }),
      at: value.noticesAt,
      renew,
      look,
    };
  }, [value, others, change, renew, look]);
}
