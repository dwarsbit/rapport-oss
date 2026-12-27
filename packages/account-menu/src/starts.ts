import { useEffect, useState } from "react";

/**
 * What a project made on the Scholarkit home starts with. The home makes the project in the
 * account and opens it in its app; the app, which has the templates and the file formats, writes
 * the first files. The choices travel in the address after the #, which no server gets to see.
 */
export interface ProjectStart {
  /** Cursive's and Polemic's template. */
  template?: string;
  /** Binder's research question. */
  question?: string;
  /** Waypoint's first year. */
  year?: { name: string; starts: string; ends: string; split: string };
}

/**
 * The days Waypoint suggests for a study plan's first year: September 1 to July 4. That is the
 * year that runs now, or the coming one from the day after it ends.
 */
export function firstYearDays(now = new Date()): { starts: string; ends: string } {
  const over = now.getMonth() > 6 || (now.getMonth() === 6 && now.getDate() > 4);
  const first = now.getFullYear() - (over ? 0 : 1);
  return { starts: `${first}-09-01`, ends: `${first + 1}-07-04` };
}

const MARK = "start";

/** The end of the address a new project opens at, from the # on. */
export function startHash(start: ProjectStart): string {
  const params = new URLSearchParams({ [MARK]: "1" });
  if (start.template) params.set("template", start.template);
  if (start.question) params.set("question", start.question);
  if (start.year)
    for (const [key, value] of Object.entries(start.year)) params.set(key, value);
  return `#${params}`;
}

/** What a new project starts with, from the end of its address, or null when it isn't new. */
export function readStart(hash: string): ProjectStart | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.get(MARK) !== "1") return null;
  const [name, starts, ends] = [
    params.get("name"),
    params.get("starts"),
    params.get("ends"),
  ];
  return {
    template: params.get("template") ?? undefined,
    question: params.get("question") ?? undefined,
    year:
      name && starts && ends
        ? { name, starts, ends, split: params.get("split") ?? "none" }
        : undefined,
  };
}

/** Takes the start out of the address: the project has its files. */
export function dropStart(): void {
  window.history.replaceState(
    window.history.state,
    "",
    window.location.pathname + window.location.search,
  );
}

// React runs effects twice in development: the files are written once.
const running = new Map<string, Promise<void>>();

/**
 * Writes a new project's first files before the app opens it. `fill` leaves a project alone that
 * isn't the reader's own or has files already: the address can come from anyone. Returns "ready"
 * when the project can open, or what went wrong.
 */
export function useProjectStart(
  id: string,
  fill: (start: ProjectStart) => Promise<void>,
): "filling" | "ready" | { problem: string } {
  const [start] = useState(() => readStart(window.location.hash));
  const [state, setState] = useState<"filling" | "ready" | { problem: string }>(
    start ? "filling" : "ready",
  );
  useEffect(() => {
    if (!start) return;
    let current = true;
    const work = running.get(id) ?? fill(start).then(dropStart);
    running.set(id, work);
    work
      .then(
        () => current && setState("ready"),
        (error: unknown) => {
          if (!current) return;
          // Gone or not shared with this account: opening it says so.
          if ((error as { status?: unknown } | null)?.status === 404) setState("ready");
          else
            setState({
              problem: error instanceof Error ? error.message : String(error),
            });
        },
      )
      .finally(() => running.delete(id));
    return () => {
      current = false;
    };
    // Once per project: the caller's function is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, start]);
  return state;
}

/** A template as the home's dialogs offer it, named as in the app, which has its files. */
export interface StartTemplate {
  id: string;
  name: string;
  look: "blank" | "page" | "slides";
}

/** The id of a Cursive project with no template. */
export const CURSIVE_BLANK = "blank";

/** Cursive's templates: the first five have a tile, the rest are under More templates…. */
export const CURSIVE_TEMPLATES: readonly StartTemplate[] = [
  { id: CURSIVE_BLANK, name: "Blank", look: "blank" },
  { id: "lecture-notes", name: "Lecture notes", look: "page" },
  { id: "research-paper", name: "Research paper", look: "page" },
  { id: "lecture-slides", name: "Lecture slides", look: "slides" },
  { id: "lab-report", name: "Lab report", look: "page" },
  { id: "literature-review", name: "Literature review", look: "page" },
  { id: "thesis-outline", name: "Thesis outline", look: "page" },
  { id: "reading-notes", name: "Reading notes", look: "page" },
  { id: "conference-talk", name: "Conference talk", look: "slides" },
  { id: "conference-poster", name: "Conference poster", look: "slides" },
  { id: "thesis-defense", name: "Thesis defense", look: "slides" },
  { id: "tutorial", name: "Tutorial", look: "page" },
  { id: "course-module", name: "Course module", look: "page" },
];

/** Polemic's templates: the general ones have a tile, the publishers' are under Publisher…. */
export const POLEMIC_TEMPLATES: readonly StartTemplate[] = [
  { id: "blank", name: "No template", look: "blank" },
  { id: "article", name: "Article", look: "page" },
  { id: "report", name: "Report", look: "page" },
  { id: "beamer", name: "Presentation", look: "slides" },
  { id: "poster", name: "Poster", look: "page" },
  { id: "thesis", name: "Thesis", look: "page" },
  { id: "acm", name: "ACM", look: "page" },
  { id: "ieee", name: "IEEE", look: "page" },
  { id: "lncs", name: "Springer LNCS", look: "page" },
  { id: "elsevier", name: "Elsevier", look: "page" },
];

/** How many of each app's templates have a tile before the rest is asked for. */
export const TEMPLATE_TILES = { cursive: 5, polemic: 6 } as const;
